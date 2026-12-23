#![allow(clippy::unwrap_used, clippy::disallowed_methods)]

mod common;

use std::fs;
use std::sync::atomic::{AtomicBool, Ordering};

use common::{World, listing, open, options, write};
use sorty_core::{Decision, Error, FileState, FolderRefusal};

#[test]
fn indexes_details_without_changing_anything() {
    let world = World::new(&["Report.PDF", "sub/deep/photo.jpg", "no extension"]);
    let file = world.find("Report.PDF");
    let metadata = fs::metadata(world.inbox.join("Report.PDF")).unwrap();
    assert_eq!(file.size, metadata.len());
    assert_eq!(file.modified, sorty_platform::times(&metadata).1);
    assert!(!file.cloud_only);
    let folder = world.engine.folder(world.folder).unwrap();
    assert_eq!((folder.counts.pending, folder.available), (3, true));
    assert_eq!(
        listing(&world.inbox),
        ["Report.PDF", "no extension", "sub/deep/photo.jpg"]
    );
}

#[test]
fn subfolders_are_optional() {
    let world = World::new(&[]);
    let other = world.dir.path().join("other");
    write(&other.join("top.txt"), "");
    write(&other.join("sub/inner.txt"), "");
    let folder = world.engine.add_folder(&other, false, false).unwrap().id;
    let summary = world
        .engine
        .scan(folder, &AtomicBool::new(false), |_| {})
        .unwrap();
    assert_eq!(summary.files, 1);
}

#[test]
fn leaves_out_hidden_files_links_and_unfinished_copies() {
    let world = World::new(&["a.txt", "hidden.txt", ".sorty-7.partial"]);
    common::hide(&world.inbox.join("hidden.txt"));
    write(&world.sorted.join("linked.txt"), "");
    // A junction back to the parent would loop forever if followed.
    for target in [&world.sorted, &world.inbox] {
        let link = world.inbox.join(format!(
            "link {}",
            target.file_name().unwrap().to_string_lossy()
        ));
        common::link_folder(target, &link);
    }
    let summary = world.scan();
    assert_eq!(summary.files, 1);
}

#[test]
fn notices_files_that_come_and_go() {
    let world = World::new(&["a.txt", "b.txt"]);
    world
        .engine
        .decide(world.id("a.txt"), Decision::Keep)
        .unwrap();
    fs::remove_file(world.inbox.join("a.txt")).unwrap();
    write(&world.inbox.join("c.txt"), "new");

    assert_eq!(world.scan().missing, 1);
    assert_eq!(world.state("a.txt"), FileState::Missing);
    assert_eq!(world.state("c.txt"), FileState::Pending);

    // A new file under the old name hasn't been decided on.
    write(&world.inbox.join("a.txt"), "different");
    world.scan();
    assert_eq!(world.state("a.txt"), FileState::Pending);
}

#[test]
fn decisions_follow_files_renamed_in_explorer() {
    let world = World::new(&["a.txt", "b.txt"]);
    world
        .engine
        .decide(world.id("a.txt"), Decision::Later)
        .unwrap();
    fs::rename(world.inbox.join("a.txt"), world.inbox.join("renamed.txt")).unwrap();
    let summary = world.scan();
    assert_eq!(summary.missing, 0);
    assert_eq!(world.state("renamed.txt"), FileState::Later);
    assert!(world.try_find("a.txt").is_none());
}

#[test]
fn an_unavailable_folder_loses_nothing() {
    let world = World::new(&["a.txt"]);
    let away = world.dir.path().join("away");
    fs::rename(&world.inbox, &away).unwrap();
    let result = world
        .engine
        .scan(world.folder, &AtomicBool::new(false), |_| {});
    assert!(matches!(result, Err(Error::FolderUnavailable)));
    assert!(!world.engine.folder(world.folder).unwrap().available);
    assert_eq!(world.state("a.txt"), FileState::Pending);

    fs::rename(&away, &world.inbox).unwrap();
    world.scan();
    assert!(world.engine.folder(world.folder).unwrap().available);
}

#[test]
fn an_unreadable_subfolder_loses_nothing() {
    let world = World::new(&["a.txt", "locked/b.txt"]);
    let locked = world.inbox.join("locked");
    common::set_readable(&locked, false);
    let summary = world.scan();
    common::set_readable(&locked, true);
    assert_eq!(
        (summary.files, summary.unreadable, summary.missing),
        (1, 1, 0)
    );
    assert_eq!(world.state("b.txt"), FileState::Pending);
}

#[test]
fn a_file_moved_during_a_scan_stays_moved() {
    let names: Vec<String> = (0..1200).map(|number| format!("{number:04}.txt")).collect();
    let world = World::new(&names.iter().map(String::as_str).collect::<Vec<_>>());
    let last = world.id("1199.txt");
    let moved = AtomicBool::new(false);
    world
        .engine
        .scan(world.folder, &AtomicBool::new(false), |_| {
            if !moved.swap(true, Ordering::Relaxed) {
                world.engine.move_to(last, &world.sorted, None).unwrap();
            }
        })
        .unwrap();
    assert_eq!(world.engine.file(last).unwrap().state, FileState::Moved);
    assert_eq!(
        world.engine.folder(world.folder).unwrap().counts.pending,
        1199
    );
}

#[test]
fn scanning_can_be_cancelled() {
    let world = World::new(&["a.txt"]);
    let result = world
        .engine
        .scan(world.folder, &AtomicBool::new(true), |_| {});
    assert!(matches!(result, Err(Error::Cancelled)));
    assert_eq!(world.state("a.txt"), FileState::Pending);
}

#[test]
fn refuses_overlapping_folders() {
    let world = World::new(&["sub/a.txt"]);
    let refusal = |path: &std::path::Path| match world.engine.add_folder(path, true, false) {
        Err(Error::FolderRefused(refusal)) => refusal,
        other => panic!("{other:?}"),
    };
    assert_eq!(
        refusal(&world.inbox),
        FolderRefusal::CoveredBy(world.folder)
    );
    assert_eq!(
        refusal(&world.inbox.join("sub")),
        FolderRefusal::CoveredBy(world.folder)
    );
    assert_eq!(
        refusal(world.dir.path()),
        FolderRefusal::Contains(world.folder)
    );
    assert_eq!(
        refusal(&world.inbox.join("sub/a.txt")),
        FolderRefusal::NotAFolder
    );
}

#[test]
fn removing_a_folder_keeps_its_files() {
    let world = World::new(&["a.txt", "b.txt"]);
    world
        .engine
        .decide(world.id("a.txt"), Decision::Keep)
        .unwrap();
    world.engine.remove_folder(world.folder).unwrap();
    assert!(world.engine.folders().unwrap().is_empty());
    assert_eq!(listing(&world.inbox), ["a.txt", "b.txt"]);
}

#[test]
fn everything_survives_a_restart() {
    let World {
        engine,
        dir,
        folder,
        ..
    } = {
        let world = World::new(&["a.txt", "b.txt"]);
        world
            .engine
            .decide(world.id("a.txt"), Decision::Keep)
            .unwrap();
        world
    };
    drop(engine);
    let (engine, report) = open(dir.path(), options());
    assert_eq!(report, Default::default());
    let counts = engine.folder(folder).unwrap().counts;
    assert_eq!((counts.pending, counts.kept), (1, 1));
}
