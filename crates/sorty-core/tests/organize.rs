//! Browsing, duplicates, rules, activity and settings.
#![allow(clippy::unwrap_used, clippy::disallowed_methods)]

mod common;

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
use std::time::{Duration, SystemTime};

use common::{World, listing, write};
use sorty_core::{
    ActivityKind, ActivityStatus, Decision, Error, FileFilter, FileState, Options, PageRequest,
    ReviewOrder, RuleDraft, Settings, Sort,
};

fn page(world: &World, filter: FileFilter, sort: Sort) -> Vec<String> {
    let request = PageRequest {
        filter,
        sort,
        limit: 100,
        ..PageRequest::default()
    };
    let page = world.engine.page(&request).unwrap();
    assert_eq!(page.total as usize, page.files.len());
    let name = |path: &Path| path.file_name().unwrap().to_string_lossy().into_owned();
    page.files.iter().map(|file| name(&file.path)).collect()
}

fn duplicates(world: &World) -> Vec<Vec<String>> {
    let groups = world
        .engine
        .duplicates(&AtomicBool::new(false), |_, _| {})
        .unwrap();
    let relative = |path: &Path| {
        path.strip_prefix(fs::canonicalize(&world.inbox).unwrap())
            .unwrap()
            .to_string_lossy()
            .replace('\\', "/")
    };
    groups
        .iter()
        .map(|group| {
            group
                .files
                .iter()
                .map(|file| relative(&file.path))
                .collect()
        })
        .collect()
}

#[test]
fn searches_sorts_and_filters() {
    let world = World::new(&[
        "Photo 10.JPG",
        "photo 9.jpg",
        "Übersicht.pdf",
        "sub/photo 1.png",
    ]);
    let all = FileFilter::default();
    let text = |text: &str| FileFilter {
        text: text.into(),
        ..FileFilter::default()
    };
    assert_eq!(
        page(&world, all, Sort::Name),
        [
            "photo 1.png",
            "photo 9.jpg",
            "Photo 10.JPG",
            "Übersicht.pdf"
        ]
    );
    assert_eq!(
        page(&world, text("  PHOTO 1"), Sort::Name),
        ["photo 1.png", "Photo 10.JPG"]
    );
    assert_eq!(page(&world, text("über"), Sort::Name), ["Übersicht.pdf"]);
    assert_eq!(page(&world, text("%"), Sort::Name), [""; 0], "no wildcards");
    let extensions = FileFilter {
        extensions: vec!["jpg".into(), "\"".into()],
        ..FileFilter::default()
    };
    assert_eq!(
        page(&world, extensions, Sort::Name),
        ["photo 9.jpg", "Photo 10.JPG"]
    );
    let counts = world.engine.extensions(None).unwrap();
    assert_eq!((counts[0].extension.as_str(), counts[0].files), ("jpg", 2));
}

#[test]
fn walks_through_subfolders() {
    let world = World::new(&["top.txt", "a/one.txt", "a/deep/two.txt", "ab/three.txt"]);
    let folders = |within: &str| {
        let found = world
            .engine
            .subfolders(world.folder, Path::new(within))
            .unwrap();
        found
            .into_iter()
            .map(|folder| (folder.path, folder.files))
            .collect::<Vec<_>>()
    };
    assert_eq!(
        folders(""),
        [(PathBuf::from("a"), 2), (PathBuf::from("ab"), 1)]
    );
    assert_eq!(folders("a"), [(Path::new("a").join("deep"), 1)]);
    let within = |path: &str, recursive| FileFilter {
        folder_id: Some(world.folder),
        within: Some(path.into()),
        recursive,
        ..FileFilter::default()
    };
    assert_eq!(page(&world, within("", false), Sort::Name), ["top.txt"]);
    assert_eq!(page(&world, within("a", false), Sort::Name), ["one.txt"]);
    assert_eq!(
        page(&world, within("a", true), Sort::Name),
        ["one.txt", "two.txt"]
    );
    assert_eq!(page(&world, within("", true), Sort::Name).len(), 4);
    assert_eq!(world.engine.all_ids(&within("a", true)).unwrap().len(), 2);
}

#[test]
fn finds_only_identical_files() {
    let world = World::new(&[]);
    // Same size and same ends; only the middle differs.
    let (mut a, mut b) = (vec![7u8; 400_000], vec![7u8; 400_000]);
    a[200_000] = 1;
    b[200_000] = 2;
    fs::write(world.inbox.join("a.bin"), &a).unwrap();
    fs::write(world.inbox.join("b.bin"), &b).unwrap();
    fs::create_dir(world.inbox.join("sub")).unwrap();
    fs::write(world.inbox.join("sub/copy of a.bin"), &a).unwrap();
    // Another name for the same data takes no extra space.
    fs::hard_link(world.inbox.join("b.bin"), world.inbox.join("b link.bin")).unwrap();
    write(&world.inbox.join("empty 1.txt"), "");
    write(&world.inbox.join("empty 2.txt"), "");
    world.scan();
    for _ in 0..2 {
        assert_eq!(
            duplicates(&world),
            [["a.bin", "sub/copy of a.bin"]],
            "also with known hashes"
        );
    }
    fs::write(world.inbox.join("sub/copy of a.bin"), &b).unwrap();
    world.scan();
    assert_eq!(duplicates(&world).len(), 1, "a changed file is read again");
}

#[test]
fn never_trashes_the_last_copy() {
    let world = World::new(&[]);
    for name in ["1.txt", "2.txt", "3.txt"] {
        write(&world.inbox.join(name), "the same");
    }
    world.scan();
    assert_eq!(duplicates(&world).len(), 1);
    let ids: Vec<i64> = ["1.txt", "2.txt", "3.txt"]
        .iter()
        .map(|name| world.id(name))
        .collect();
    let trash = |ids: &[i64]| {
        let summary = world.engine.summarize(ids).unwrap();
        world.engine.trash_duplicates(ids, Some(summary)).unwrap()
    };
    assert!(matches!(
        world.engine.trash_duplicates(&ids, None),
        Err(Error::NotConfirmed { .. })
    ));
    for (_, result) in trash(&ids) {
        assert!(
            matches!(result, Err(Error::LastCopy)),
            "all copies at once: {result:?}"
        );
    }
    // A second name isn't a second copy.
    fs::hard_link(world.inbox.join("1.txt"), world.inbox.join("link to 1.txt")).unwrap();
    world.scan();
    assert_eq!(duplicates(&world).len(), 1);
    // The others changed after the search, so what looks like a spare is unique.
    write(&world.inbox.join("2.txt"), "not same");
    write(&world.inbox.join("3.txt"), "elsewise");
    let result = &trash(&ids[..1])[0].1;
    assert!(matches!(result, Err(Error::LastCopy)), "{result:?}");
    assert_eq!(listing(&world.inbox).len(), 4);
}

fn rule(world: &World, change: impl FnOnce(&mut RuleDraft)) -> i64 {
    let destination_id = world.engine.add_destination(&world.sorted).unwrap().id;
    let mut draft = RuleDraft {
        name: "Rule".into(),
        enabled: true,
        destination_id,
        ..RuleDraft::default()
    };
    change(&mut draft);
    world.engine.save_rule(None, &draft).unwrap()
}

fn planned(world: &World) -> Vec<String> {
    let plan = world.engine.plan_rules().unwrap();
    plan.moves
        .iter()
        .map(|item| {
            item.file
                .path
                .file_name()
                .unwrap()
                .to_string_lossy()
                .into_owned()
        })
        .collect()
}

#[test]
fn rules_match_on_every_condition() {
    let world = World::new(&[
        "Invoice 1.pdf",
        "invoice.txt",
        "other.pdf",
        "kept invoice.pdf",
    ]);
    world
        .engine
        .decide(world.id("kept invoice.pdf"), Decision::Keep)
        .unwrap();
    let id = rule(&world, |rule| {
        rule.extensions = vec!["pdf".into()];
        rule.name_contains = "INVOICE".into();
    });
    assert_eq!(
        planned(&world),
        ["Invoice 1.pdf"],
        "decided files are left alone"
    );
    let mut draft = world.engine.rules().unwrap()[0].draft.clone();
    draft.enabled = false;
    assert_eq!(world.engine.save_rule(Some(id), &draft).unwrap(), id);
    assert_eq!(planned(&world), [""; 0]);
    world.engine.delete_rule(id).unwrap();
    assert!(world.engine.rules().unwrap().is_empty());

    let old = SystemTime::now() - Duration::from_secs(40 * 24 * 3600);
    let file = fs::File::options()
        .write(true)
        .open(world.inbox.join("other.pdf"))
        .unwrap();
    file.set_modified(old).unwrap();
    drop(file);
    world.scan();
    let id = rule(&world, |rule| rule.min_age_days = 30);
    assert_eq!(planned(&world), ["other.pdf"]);
    world.engine.delete_rule(id).unwrap();
    rule(&world, |rule| rule.min_size = 12);
    assert_eq!(planned(&world), ["Invoice 1.pdf"]);
}

#[test]
fn a_rule_for_everything_is_refused() {
    let world = World::new(&["a.txt"]);
    let destination_id = world.engine.add_destination(&world.sorted).unwrap().id;
    let draft = RuleDraft {
        enabled: true,
        destination_id,
        name_contains: "  ".into(),
        ..RuleDraft::default()
    };
    assert!(world.engine.save_rule(None, &draft).is_err());
}

#[test]
fn applies_exactly_the_plan_that_was_shown() {
    let world = World::new(&["a.txt", "b.txt", "c.txt"]);
    write(&world.sorted.join("b.txt"), "precious");
    rule(&world, |rule| rule.extensions = vec!["txt".into()]);
    let old = world.engine.plan_rules().unwrap();
    let plan = world.engine.plan_rules().unwrap();
    assert!(matches!(
        world.engine.apply_plan(old.id),
        Err(Error::PlanExpired)
    ));
    // Not in the plan, so not moved.
    write(&world.inbox.join("new.txt"), "");
    world.scan();

    let results = world.engine.apply_plan(plan.id).unwrap();
    let ok: Vec<bool> = results.iter().map(|(_, result)| result.is_ok()).collect();
    assert_eq!(ok, [true, false, true], "a taken name stays behind");
    assert_eq!(listing(&world.inbox), ["b.txt", "new.txt"]);
    assert_eq!(common::read(world.sorted.join("b.txt")), "precious");
    assert!(
        matches!(world.engine.apply_plan(plan.id), Err(Error::PlanExpired)),
        "only once"
    );
    assert_eq!(world.engine.undo().unwrap().len(), 2);
    assert_eq!(listing(&world.inbox).len(), 4);
}

#[test]
fn activity_lists_what_changed_files() {
    let world = World::new(&["a.txt", "b.txt"]);
    let a = world.id("a.txt");
    world
        .engine
        .decide(world.id("b.txt"), Decision::Keep)
        .unwrap();
    let moved = world.engine.move_to(a, &world.sorted, None).unwrap();
    world.engine.undo_operation(moved).unwrap();
    assert!(
        matches!(world.engine.undo(), Ok(done) if done.len() == 1),
        "only Keep is left to undo"
    );
    world.engine.rename(a, "c.txt").unwrap();
    let list = world.engine.activity(None, 10).unwrap();
    let shown: Vec<_> = list.iter().map(|item| (item.kind, item.status)).collect();
    assert_eq!(
        shown,
        [
            (ActivityKind::Rename, ActivityStatus::Done),
            (ActivityKind::Move, ActivityStatus::Undone)
        ]
    );
    assert_eq!(
        world.engine.activity(Some(list[0].id), 10).unwrap(),
        list[1..]
    );
}

#[test]
fn settings_change_order_and_hidden_files() {
    let world = World::new(&["b.txt", "a longer name.txt"]);
    // Written in the same instant, both could be the oldest.
    let old = SystemTime::now() - Duration::from_secs(3600);
    let file = fs::File::options()
        .write(true)
        .open(world.inbox.join("b.txt"))
        .unwrap();
    file.set_modified(old).unwrap();
    drop(file);
    world.scan();
    let first = || {
        let request = sorty_core::QueueRequest {
            filter: FileFilter::default(),
            state: FileState::Pending,
            skipped: vec![],
            first: None,
            limit: 1,
        };
        let queue = world.engine.queue(&request).unwrap();
        queue.files[0]
            .path
            .file_name()
            .unwrap()
            .to_string_lossy()
            .into_owned()
    };
    for (order, name) in [
        (ReviewOrder::Name, "a longer name.txt"),
        (ReviewOrder::Oldest, "b.txt"),
    ] {
        world
            .engine
            .set_settings(Settings {
                order,
                include_hidden: true,
                ..Settings::default()
            })
            .unwrap();
        assert_eq!(world.engine.settings().unwrap().order, order);
        assert_eq!(first(), name);
    }
    write(&world.inbox.join("hidden.txt"), "");
    common::hide(&world.inbox.join("hidden.txt"));
    assert_eq!(world.scan().files, 3);
    world.engine.set_settings(Settings::default()).unwrap();
    assert_eq!(world.scan().files, 2);
}

#[test]
fn forgetting_everything_keeps_the_files() {
    let world = World::new(&["a.txt"]);
    rule(&world, |rule| rule.min_size = 1);
    world
        .engine
        .move_to(world.id("a.txt"), &world.sorted, None)
        .unwrap();
    world.engine.forget_everything().unwrap();
    assert!(world.engine.folders().unwrap().is_empty() && world.engine.rules().unwrap().is_empty());
    assert!(matches!(world.engine.undo(), Err(Error::NothingToUndo)));
    assert_eq!(listing(&world.sorted), ["a.txt"]);
}

#[test]
fn the_look_of_the_app_outlives_a_restart_and_starting_over() {
    let world = World::new(&["a.txt"]);
    let engine = &world.engine;
    engine
        .remember_for_interface("sorty.appearance", "light")
        .unwrap();
    engine
        .remember_for_interface("sorty.appearance", "dark")
        .unwrap();
    engine.store_value("other", "gone").unwrap();
    engine.forget_everything().unwrap();
    assert_eq!(engine.stored("other").unwrap(), None);
    // As after a crash: opened again while nothing was closed properly.
    let (again, _) = common::open(world.dir.path(), Options::default());
    let kept = again.interface_memory().unwrap();
    assert_eq!(kept.len(), 1);
    assert_eq!(kept["sorty.appearance"], "dark");
}
