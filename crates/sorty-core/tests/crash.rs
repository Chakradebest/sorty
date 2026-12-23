//! Requirement D5. Each case runs in its own process, which stops dead at one
//! step. The engine is then reopened and must work out what happened.
#![allow(clippy::unwrap_used, clippy::disallowed_methods)]

mod common;

use std::env;
use std::fs;
use std::path::PathBuf;
use std::process::Command;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

use common::{listing, open, options, read, write};
use sorty_core::{Engine, FileState, Options, Step};

const STOPPED: i32 = 77;

#[derive(Debug, PartialEq)]
enum Outcome {
    Completed,
    Reverted,
    Unclear,
}
use Outcome::{Completed, Reverted, Unclear};

/// Runs `action` in a new process that stops at `step`, then reopens the engine.
fn crash(action: &str, step: Step, copy: bool) -> (tempfile::TempDir, Engine, Outcome) {
    let dir = tempfile::tempdir().unwrap();
    write(&dir.path().join("inbox/a.txt"), "contents");
    fs::create_dir(dir.path().join("sorted")).unwrap();
    let status = Command::new(env::current_exe().unwrap())
        .args(["child", "--exact", "--ignored"])
        .env("SORTY_DIR", dir.path())
        .env("SORTY_ACTION", action)
        .env("SORTY_STEP", format!("{step:?}"))
        .env("SORTY_COPY", copy.to_string())
        .output()
        .unwrap()
        .status;
    assert_eq!(
        status.code(),
        Some(STOPPED),
        "{action} never reached {step:?}"
    );

    let (engine, report) = open(dir.path(), options());
    let outcome = match (
        &report.completed[..],
        &report.reverted[..],
        &report.unclear[..],
    ) {
        ([_], [], []) => Completed,
        ([], [_], []) => Reverted,
        ([], [], [_]) => Unclear,
        other => panic!("{other:?}"),
    };
    (dir, engine, outcome)
}

#[test]
#[ignore = "started by the tests below"]
fn child() {
    let Ok(dir) = env::var("SORTY_DIR").map(PathBuf::from) else {
        return;
    };
    let (step, action) = (
        env::var("SORTY_STEP").unwrap(),
        env::var("SORTY_ACTION").unwrap(),
    );
    let armed = Arc::new(AtomicBool::new(false));
    let trigger = Arc::clone(&armed);
    let (engine, _) = open(
        &dir,
        Options {
            always_copy: env::var("SORTY_COPY").unwrap() == "true",
            on_step: Some(Box::new(move |reached| {
                if trigger.load(Ordering::Relaxed) && format!("{reached:?}") == step {
                    std::process::exit(STOPPED);
                }
            })),
            ..options()
        },
    );
    let folder = engine
        .add_folder(&dir.join("inbox"), true, false)
        .unwrap()
        .id;
    engine
        .scan(folder, &AtomicBool::new(false), |_| {})
        .unwrap();
    let id = engine.files(folder, FileState::Pending, 1).unwrap()[0].id;
    let run = |action: &str| match action {
        "move" => engine.move_to(id, &dir.join("sorted"), None).map(drop),
        "rename" => engine.rename(id, "b.txt").map(drop),
        "trash" => engine.trash(id).map(drop),
        _ => engine.undo().map(drop),
    };
    if let Some(first) = action.strip_prefix("undo ") {
        run(first).unwrap();
        armed.store(true, Ordering::Relaxed);
        run("undo").unwrap();
    } else {
        armed.store(true, Ordering::Relaxed);
        run(&action).unwrap();
    }
}

fn state(engine: &Engine, state: FileState) -> usize {
    let folder = engine.folders().unwrap()[0].id;
    engine.files(folder, state, 9).unwrap().len()
}

#[test]
fn interrupted_moves() {
    for (step, copy, expected) in [
        (Step::Planned, false, Reverted),
        (Step::Changed, false, Completed),
        (Step::Planned, true, Reverted),
        (Step::Copied, true, Reverted),
        (Step::Placed, true, Unclear),
        (Step::Changed, true, Completed),
    ] {
        let (dir, engine, outcome) = crash("move", step, copy);
        assert_eq!(outcome, expected, "{step:?}, copy: {copy}");
        let (at_source, at_dest) = match outcome {
            Reverted => (true, false),
            Completed => (false, true),
            Unclear => (true, true),
        };
        let expect = |there: bool| {
            if there {
                vec!["a.txt".to_owned()]
            } else {
                vec![]
            }
        };
        assert_eq!(
            listing(&dir.path().join("inbox")),
            expect(at_source),
            "{step:?}"
        );
        assert_eq!(
            listing(&dir.path().join("sorted")),
            expect(at_dest),
            "{step:?}"
        );
        let moved = usize::from(outcome == Completed);
        assert_eq!(state(&engine, FileState::Moved), moved);
        assert_eq!(state(&engine, FileState::Pending), 1 - moved);
    }
}

#[test]
fn interrupted_renames() {
    for (step, expected, name) in [
        (Step::Planned, Reverted, "a.txt"),
        (Step::Changed, Completed, "b.txt"),
    ] {
        let (dir, engine, outcome) = crash("rename", step, false);
        assert_eq!(outcome, expected);
        assert_eq!(listing(&dir.path().join("inbox")), [name]);
        let folder = engine.folders().unwrap()[0].id;
        assert!(
            engine.files(folder, FileState::Pending, 1).unwrap()[0]
                .path
                .ends_with(name)
        );
    }
}

#[test]
fn interrupted_undo_of_a_move() {
    for (step, copy, expected) in [
        (Step::Planned, false, Reverted),
        (Step::Changed, false, Completed),
        (Step::Copied, true, Reverted),
        (Step::Placed, true, Unclear),
        (Step::Changed, true, Completed),
    ] {
        let (dir, engine, outcome) = crash("undo move", step, copy);
        assert_eq!(outcome, expected, "{step:?}, copy: {copy}");
        let back = usize::from(outcome == Completed);
        assert_eq!(state(&engine, FileState::Pending), back);
        let everywhere = [
            listing(&dir.path().join("inbox")),
            listing(&dir.path().join("sorted")),
        ]
        .concat();
        assert_eq!(
            everywhere.len(),
            if outcome == Unclear { 2 } else { 1 },
            "{everywhere:?}"
        );
    }
}

#[test]
#[ignore = "uses the real Recycle Bin"]
fn interrupted_trash() {
    let (dir, engine, outcome) = crash("trash", Step::Planned, false);
    assert_eq!((outcome, state(&engine, FileState::Pending)), (Reverted, 1));
    assert_eq!(listing(&dir.path().join("inbox")), ["a.txt"]);

    // Recycled, but the journal never learned where to. It's found by identity.
    let (dir, engine, outcome) = crash("trash", Step::Changed, false);
    assert_eq!(
        (outcome, state(&engine, FileState::Trashed)),
        (Completed, 1)
    );
    engine.undo_operation(1).unwrap();
    assert_eq!(read(dir.path().join("inbox/a.txt")), "contents");

    let (dir, engine, outcome) = crash("undo trash", Step::Planned, false);
    assert_eq!((outcome, state(&engine, FileState::Trashed)), (Reverted, 1));
    engine.undo_operation(1).unwrap();
    assert_eq!(read(dir.path().join("inbox/a.txt")), "contents");

    let (dir, engine, outcome) = crash("undo trash", Step::Changed, false);
    assert_eq!(
        (outcome, state(&engine, FileState::Pending)),
        (Completed, 1)
    );
    assert_eq!(read(dir.path().join("inbox/a.txt")), "contents");
}
