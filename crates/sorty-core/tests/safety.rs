//! The safety requirements of PRODUCT_SPEC.md, section 4.D.
#![allow(clippy::unwrap_used, clippy::disallowed_methods)]

mod common;

use std::fs;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use common::{World, copying, listing, options, read, write};
use sorty_core::{BatchSummary, Decision, Error, FileState, Options, Step, UndoFailure};

/// Runs `action` with the path when an operation reaches `step`, as if another
/// program got in at that moment.
fn interfere(
    mut options: Options,
    step: Step,
    action: fn(&PathBuf),
) -> (Options, Arc<Mutex<PathBuf>>) {
    let target = Arc::new(Mutex::new(PathBuf::new()));
    let shared = Arc::clone(&target);
    options.on_step = Some(Box::new(move |reached| {
        if reached == step {
            action(&shared.lock().unwrap());
        }
    }));
    (options, target)
}

#[test]
fn d1_never_overwrites_even_if_the_name_is_taken_mid_operation() {
    for (base, step) in [
        (options(), Step::Planned),
        (copying(), Step::Planned),
        (copying(), Step::Copied),
    ] {
        let (options, target) = interfere(base, step, |path| write(path, "precious"));
        let world = World::with(&["a.txt"], options);
        let dest = world.sorted.join("a.txt");
        *target.lock().unwrap() = dest.clone();

        let result = world.engine.move_to(world.id("a.txt"), &world.sorted, None);

        assert!(
            matches!(result, Err(Error::NameTaken { .. })),
            "{step:?}: {result:?}"
        );
        assert_eq!(read(&dest), "precious");
        assert_eq!(read(world.inbox.join("a.txt")), "a.txt");
        assert_eq!(world.state("a.txt"), FileState::Pending);
        assert_eq!(listing(&world.sorted), ["a.txt"], "nothing left behind");
    }
}

#[test]
fn d2_a_conflict_suggests_a_free_name() {
    let world = World::new(&["report.pdf", "b.txt"]);
    write(&world.sorted.join("report.pdf"), "precious");
    let id = world.id("report.pdf");
    let Err(Error::NameTaken { suggestion }) = world.engine.move_to(id, &world.sorted, None) else {
        panic!("expected a conflict");
    };
    assert_eq!(suggestion, "report (2).pdf");
    world
        .engine
        .move_to(id, &world.sorted, Some(&suggestion))
        .unwrap();
    assert_eq!(read(world.sorted.join("report.pdf")), "precious");
    assert_eq!(read(world.sorted.join("report (2).pdf")), "report.pdf");

    let renamed = world.engine.rename(world.id("b.txt"), "B.TXT");
    assert!(renamed.is_ok(), "changing only the case isn't a conflict");
}

#[cfg(windows)]
#[test]
fn d3_a_file_that_cannot_be_recycled_is_untouched() {
    let world = World::new(&["a.txt"]);
    let mut open = fs::OpenOptions::new();
    std::os::windows::fs::OpenOptionsExt::share_mode(open.read(true), 0x3);
    let _in_use = open.open(world.inbox.join("a.txt")).unwrap();
    let result = world.engine.trash(world.id("a.txt"));
    assert!(
        matches!(result, Err(Error::InUse | Error::CannotRecycle(_))),
        "{result:?}"
    );
    assert_eq!(world.state("a.txt"), FileState::Pending);
    assert_eq!(listing(&world.inbox), ["a.txt"]);
}

#[test]
fn d4_acts_only_on_the_file_that_was_shown() {
    let world = World::new(&["edited.txt", "gone.txt", "swapped.txt"]);
    let (edited, gone, swapped) = (
        world.id("edited.txt"),
        world.id("gone.txt"),
        world.id("swapped.txt"),
    );

    write(
        &world.inbox.join("edited.txt"),
        "something longer than before",
    );
    let result = world.engine.move_to(edited, &world.sorted, None);
    assert!(matches!(result, Err(Error::FileChanged)));
    assert_eq!(
        world.engine.file(edited).unwrap().size,
        28,
        "the index is corrected"
    );
    world.engine.move_to(edited, &world.sorted, None).unwrap();

    fs::remove_file(world.inbox.join("gone.txt")).unwrap();
    assert!(matches!(world.engine.trash(gone), Err(Error::FileMissing)));
    assert_eq!(world.state("gone.txt"), FileState::Missing);

    // Same name, size and date, but another file.
    world.engine.decide(swapped, Decision::Later).unwrap();
    let path = world.inbox.join("swapped.txt");
    let modified = fs::metadata(&path).unwrap().modified().unwrap();
    fs::rename(&path, world.dir.path().join("original.txt")).unwrap();
    write(&path, "SWAPPED.TXT");
    fs::File::options()
        .write(true)
        .open(&path)
        .unwrap()
        .set_modified(modified)
        .unwrap();
    assert!(matches!(
        world.engine.trash(swapped),
        Err(Error::FileChanged)
    ));
    assert_eq!(read(&path), "SWAPPED.TXT");
}

#[test]
fn d4_refuses_a_folder_replaced_by_a_link() {
    let world = World::new(&["sub/a.txt"]);
    let id = world.id("a.txt");
    fs::rename(world.inbox.join("sub"), world.dir.path().join("outside")).unwrap();
    common::link_folder(&world.dir.path().join("outside"), &world.inbox.join("sub"));
    assert!(matches!(
        world.engine.move_to(id, &world.sorted, None),
        Err(Error::FileChanged)
    ));
    assert_eq!(listing(&world.sorted), [""; 0]);
}

#[test]
fn d6_a_damaged_copy_is_removed_and_the_original_kept() {
    let (options, target) = interfere(copying(), Step::Copied, |folder| {
        let partial = fs::read_dir(folder)
            .unwrap()
            .next()
            .unwrap()
            .unwrap()
            .path();
        fs::write(partial, "A.TXT").unwrap();
    });
    let world = World::with(&["a.txt"], options);
    *target.lock().unwrap() = world.sorted.clone();
    let result = world.engine.move_to(world.id("a.txt"), &world.sorted, None);
    assert!(matches!(result, Err(Error::CopyMismatch)), "{result:?}");
    assert_eq!(read(world.inbox.join("a.txt")), "a.txt");
    assert_eq!(listing(&world.sorted), [""; 0]);
}

/// Without locks another program can write, so the move has to notice and back out.
#[cfg(unix)]
#[test]
fn d6_an_original_that_changes_while_it_is_copied_is_kept() {
    for step in [Step::Copied, Step::Placed] {
        let (options, target) = interfere(copying(), step, |path| {
            fs::write(path, "changed meanwhile").unwrap();
        });
        let world = World::with(&["a.txt"], options);
        *target.lock().unwrap() = world.inbox.join("a.txt");
        let result = world.engine.move_to(world.id("a.txt"), &world.sorted, None);
        assert!(
            matches!(result, Err(Error::CopyMismatch | Error::FileChanged)),
            "{result:?}"
        );
        assert_eq!(read(world.inbox.join("a.txt")), "changed meanwhile");
        assert_eq!(listing(&world.sorted), [""; 0]);
    }
}

#[cfg(windows)]
#[test]
fn d6_the_original_cannot_change_while_it_is_copied() {
    let (options, target) = interfere(copying(), Step::Copied, |path| {
        assert!(
            fs::write(path, "changed").is_err(),
            "the original must be locked"
        );
    });
    let world = World::with(&["a.txt"], options);
    *target.lock().unwrap() = world.inbox.join("a.txt");
    world
        .engine
        .move_to(world.id("a.txt"), &world.sorted, None)
        .unwrap();
    assert_eq!(read(world.sorted.join("a.txt")), "a.txt");
    assert_eq!(listing(&world.inbox), [""; 0]);
}

#[test]
fn d7_undo_puts_files_back() {
    for options in [options(), copying()] {
        let world = World::with(&["a.txt", "b.txt"], options);
        let (a, b) = (world.id("a.txt"), world.id("b.txt"));
        world.engine.decide(a, Decision::Later).unwrap();
        world
            .engine
            .move_to(a, &world.sorted, Some("moved.txt"))
            .unwrap();
        world.engine.rename(b, "renamed.md").unwrap();
        assert_eq!(world.state("renamed.md"), FileState::Pending);

        world.engine.undo().unwrap();
        world.engine.undo().unwrap();
        assert_eq!(listing(&world.inbox), ["a.txt", "b.txt"]);
        assert_eq!(world.engine.file(a).unwrap().state, FileState::Later);
        world.engine.undo().unwrap();
        assert_eq!(world.engine.file(a).unwrap().state, FileState::Pending);
        assert!(matches!(world.engine.undo(), Err(Error::NothingToUndo)));

        for _ in 0..3 {
            world.engine.redo().unwrap();
        }
        assert_eq!(listing(&world.inbox), ["renamed.md"]);
        assert_eq!(read(world.sorted.join("moved.txt")), "a.txt");
        assert!(matches!(world.engine.redo(), Err(Error::NothingToUndo)));

        for _ in 0..3 {
            world.engine.undo().unwrap();
        }
        assert_eq!(listing(&world.inbox), ["a.txt", "b.txt"]);
        assert_eq!(listing(&world.sorted), [""; 0]);
    }
}

#[test]
fn d7_undo_steps_back_through_a_chain_of_moves() {
    for options in [options(), copying()] {
        let world = World::with(&["a.txt"], options);
        let (first, second) = (world.inbox.join("first"), world.inbox.join("second"));
        fs::create_dir(&first).unwrap();
        fs::create_dir(&second).unwrap();
        world
            .engine
            .move_to(world.id("a.txt"), &first, None)
            .unwrap();
        world
            .engine
            .move_to(world.id("first/a.txt"), &second, None)
            .unwrap();
        world
            .engine
            .rename(world.id("second/a.txt"), "b.txt")
            .unwrap();
        assert_eq!(listing(&world.inbox), ["second/b.txt"]);
        for expected in ["second/a.txt", "first/a.txt", "a.txt"] {
            world.engine.undo().unwrap();
            assert_eq!(listing(&world.inbox), [expected]);
        }
        let folder = world.engine.folder(world.folder).unwrap();
        assert_eq!((folder.counts.pending, folder.counts.kept), (1, 0));
    }
}

#[test]
fn d7_undo_refuses_when_it_would_do_harm() {
    let world = World::new(&["a.txt", "b.txt", "c.txt", "sub/d.txt"]);
    let refused = |expected| match world.engine.undo() {
        Err(Error::CannotUndo(reason)) => assert_eq!(reason, expected),
        other => panic!("{other:?}"),
    };

    world
        .engine
        .move_to(world.id("a.txt"), &world.sorted, None)
        .unwrap();
    write(&world.inbox.join("a.txt"), "newer");
    refused(UndoFailure::NameTaken);
    assert_eq!(read(world.inbox.join("a.txt")), "newer");
    assert_eq!(read(world.sorted.join("a.txt")), "a.txt");
    fs::remove_file(world.inbox.join("a.txt")).unwrap();
    world.engine.undo().unwrap();

    world
        .engine
        .move_to(world.id("b.txt"), &world.sorted, None)
        .unwrap();
    fs::remove_file(world.sorted.join("b.txt")).unwrap();
    write(&world.sorted.join("b.txt"), "someone else's");
    refused(UndoFailure::FileMoved);
    assert_eq!(read(world.sorted.join("b.txt")), "someone else's");

    world
        .engine
        .move_to(world.id("d.txt"), &world.sorted, None)
        .unwrap();
    fs::remove_dir(world.inbox.join("sub")).unwrap();
    refused(UndoFailure::OriginalFolderMissing);
}

#[test]
fn d7_undo_keeps_edits_made_after_a_move() {
    let world = World::new(&["a.txt"]);
    world
        .engine
        .move_to(world.id("a.txt"), &world.sorted, None)
        .unwrap();
    let mut file = fs::File::options()
        .append(true)
        .open(world.sorted.join("a.txt"))
        .unwrap();
    std::io::Write::write_all(&mut file, b" edited").unwrap();
    drop(file);
    world.engine.undo().unwrap();
    assert_eq!(read(world.inbox.join("a.txt")), "a.txt edited");
    world
        .engine
        .decide(world.id("a.txt"), Decision::Keep)
        .unwrap();
}

#[test]
fn d8_several_files_need_exact_confirmation() {
    let world = World::new(&["a.txt", "b.txt", "c.txt"]);
    let ids = [world.id("a.txt"), world.id("b.txt"), world.id("c.txt")];
    write(&world.sorted.join("b.txt"), "precious");
    for wrong in [
        None,
        Some(BatchSummary {
            count: 2,
            bytes: 15,
        }),
    ] {
        let result = world.engine.move_many(&ids, &world.sorted, wrong);
        assert!(
            matches!(
                result,
                Err(Error::NotConfirmed {
                    count: 3,
                    bytes: 15
                })
            ),
            "{result:?}"
        );
        assert!(matches!(
            world.engine.trash_many(&ids, wrong),
            Err(Error::NotConfirmed { .. })
        ));
    }
    assert_eq!(listing(&world.inbox).len(), 3);

    let summary = world.engine.summarize(&ids).unwrap();
    let results = world
        .engine
        .move_many(&ids, &world.sorted, Some(summary))
        .unwrap();
    let ok: Vec<bool> = results.iter().map(|(_, result)| result.is_ok()).collect();
    assert_eq!(
        ok,
        [true, false, true],
        "one conflict doesn't stop the rest"
    );
    assert_eq!(
        world.engine.undo().unwrap().len(),
        2,
        "one undo covers the batch"
    );
    assert_eq!(listing(&world.inbox), ["a.txt", "b.txt", "c.txt"]);
    assert_eq!(read(world.sorted.join("b.txt")), "precious");
}

#[cfg(windows)]
#[test]
fn d9_moving_keeps_dates_and_the_internet_mark() {
    for options in [options(), copying()] {
        let world = World::with(&["a.txt"], options);
        fs::write(world.inbox.join("a.txt:Zone.Identifier"), "ZoneId=3").unwrap();
        world.scan();
        let before = fs::metadata(world.inbox.join("a.txt")).unwrap();
        std::thread::sleep(std::time::Duration::from_millis(30));
        world
            .engine
            .move_to(world.id("a.txt"), &world.sorted, None)
            .unwrap();
        let after = fs::metadata(world.sorted.join("a.txt")).unwrap();
        assert_eq!(before.modified().unwrap(), after.modified().unwrap());
        assert_eq!(before.created().unwrap(), after.created().unwrap());
        assert_eq!(read(world.sorted.join("a.txt:Zone.Identifier")), "ZoneId=3");
    }
}

#[test]
fn a_file_sorted_into_a_reviewed_folder_is_not_reviewed_again() {
    let world = World::new(&["a.txt"]);
    let invoices = world.inbox.join("invoices");
    fs::create_dir(&invoices).unwrap();
    world
        .engine
        .move_to(world.id("a.txt"), &invoices, None)
        .unwrap();
    world.scan();
    let counts = world.engine.folder(world.folder).unwrap().counts;
    assert_eq!((counts.pending, counts.kept), (0, 1));
    world.engine.undo().unwrap();
    world.scan();
    let counts = world.engine.folder(world.folder).unwrap().counts;
    assert_eq!((counts.pending, counts.kept), (1, 0));
}

#[test]
fn rejects_names_that_would_leave_the_folder() {
    let world = World::new(&["a.txt"]);
    let id = world.id("a.txt");
    for name in [r"..\a.txt", "../a.txt", r"C:\a.txt", "a.txt:stream", "nul"] {
        assert!(
            matches!(world.engine.rename(id, name), Err(Error::InvalidName(_))),
            "{name}"
        );
        let moved = world.engine.move_to(id, &world.sorted, Some(name));
        assert!(matches!(moved, Err(Error::InvalidName(_))), "{name}");
    }
    assert_eq!(
        listing(world.dir.path())
            .iter()
            .filter(|name| name.ends_with(".txt"))
            .count(),
        1
    );
}

#[test]
fn a_read_only_file_can_be_moved_both_ways() {
    for options in [options(), copying()] {
        let world = World::with(&["a.txt"], options);
        let path = world.inbox.join("a.txt");
        let mut permissions = fs::metadata(&path).unwrap().permissions();
        permissions.set_readonly(true);
        fs::set_permissions(&path, permissions.clone()).unwrap();
        world
            .engine
            .move_to(world.id("a.txt"), &world.sorted, None)
            .unwrap();
        assert_eq!(listing(&world.inbox), [""; 0]);
        world.engine.undo().unwrap();
        assert!(fs::metadata(&path).unwrap().permissions().readonly());
        #[allow(clippy::permissions_set_readonly_false)]
        permissions.set_readonly(false);
        fs::set_permissions(&path, permissions).unwrap();
    }
}
