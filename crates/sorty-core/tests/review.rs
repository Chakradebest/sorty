#![allow(clippy::unwrap_used, clippy::disallowed_methods)]

mod common;

use std::fs::{self, File};
use std::io::Read;
use std::time::{Duration, SystemTime};

use common::{World, write};
use sorty_core::{Decision, Error, FileFilter, FileState, QueueRequest};

fn aged(names: &[&str]) -> World {
    let world = World::new(names);
    for (age, name) in names.iter().enumerate() {
        let time = SystemTime::now() - Duration::from_secs(60 * (age as u64 + 1));
        File::options()
            .write(true)
            .open(world.inbox.join(name))
            .unwrap()
            .set_modified(time)
            .unwrap();
    }
    world.scan();
    world
}

fn names(world: &World, request: &QueueRequest) -> (Vec<String>, u64) {
    let queue = world.engine.queue(request).unwrap();
    let names = queue.files.iter().map(|file| {
        file.path
            .file_name()
            .unwrap()
            .to_string_lossy()
            .into_owned()
    });
    (names.collect(), queue.remaining)
}

fn inbox(world: &World) -> QueueRequest {
    QueueRequest {
        filter: FileFilter {
            folder_id: Some(world.folder),
            ..FileFilter::default()
        },
        state: FileState::Pending,
        skipped: vec![],
        first: None,
        limit: 2,
    }
}

#[test]
fn offers_the_newest_files_first() {
    let world = aged(&["a.txt", "b.txt", "c.txt"]);
    assert_eq!(
        names(&world, &inbox(&world)),
        (vec!["a.txt".into(), "b.txt".into()], 3)
    );
}

#[test]
fn skipped_files_wait_and_a_restored_file_comes_first() {
    let world = aged(&["a.txt", "b.txt", "c.txt"]);
    let request = QueueRequest {
        skipped: vec![world.id("a.txt")],
        first: Some(world.id("c.txt")),
        ..inbox(&world)
    };
    assert_eq!(
        names(&world, &request),
        (vec!["c.txt".into(), "b.txt".into()], 2)
    );
}

#[test]
fn a_file_decided_earlier_can_be_picked_again() {
    let world = aged(&["a.txt", "b.txt"]);
    let b = world.id("b.txt");
    world.engine.decide(b, Decision::Keep).unwrap();
    assert_eq!(names(&world, &inbox(&world)).1, 1);
    let request = QueueRequest {
        first: Some(b),
        ..inbox(&world)
    };
    assert_eq!(
        names(&world, &request),
        (vec!["b.txt".into(), "a.txt".into()], 2)
    );
    world.engine.move_to(b, &world.sorted, None).unwrap();
    assert_eq!(names(&world, &request).1, 1, "but not once it has gone");
}

#[test]
fn later_is_a_queue_of_its_own() {
    let world = aged(&["a.txt", "b.txt"]);
    world
        .engine
        .decide(world.id("b.txt"), Decision::Later)
        .unwrap();
    let later = QueueRequest {
        filter: FileFilter::default(),
        state: FileState::Later,
        ..inbox(&world)
    };
    assert_eq!(names(&world, &later), (vec!["b.txt".into()], 1));
    assert_eq!(names(&world, &inbox(&world)), (vec!["a.txt".into()], 1));
}

#[test]
fn destinations_are_remembered_by_last_use() {
    let world = World::new(&["a.txt", "b.txt"]);
    let other = world.dir.path().join("other");
    fs::create_dir(&other).unwrap();
    let first = world.engine.add_destination(&world.sorted).unwrap();
    std::thread::sleep(Duration::from_millis(5));
    let second = world.engine.add_destination(&other).unwrap();
    let order = || {
        world
            .engine
            .destinations(9)
            .unwrap()
            .iter()
            .map(|folder| folder.id)
            .collect::<Vec<_>>()
    };
    assert_eq!(order(), [second.id, first.id]);

    std::thread::sleep(Duration::from_millis(5));
    world
        .engine
        .move_to_destination(world.id("a.txt"), first.id, None)
        .unwrap();
    assert!(world.sorted.join("a.txt").exists());
    assert_eq!(order(), [first.id, second.id]);
    assert_eq!(world.engine.add_destination(&other).unwrap().id, second.id);

    fs::remove_dir(&other).unwrap();
    assert_eq!(order(), [first.id]);
    let gone = world
        .engine
        .move_to_destination(world.id("b.txt"), second.id, None);
    assert!(matches!(gone, Err(Error::FolderUnavailable)));
}

#[test]
fn previews_read_only_files_that_belong_to_the_folder() {
    let world = World::new(&["a.txt", "sub/b.txt"]);
    let (_, mut open) = world
        .engine
        .open_for_preview(world.id("a.txt"), false)
        .unwrap();
    let mut text = String::new();
    open.read_to_string(&mut text).unwrap();
    assert_eq!(text, "a.txt");
    // An open preview must not get in the way of an action.
    world
        .engine
        .move_to(world.id("a.txt"), &world.sorted, None)
        .unwrap();
    assert!(matches!(
        world.engine.open_for_preview(world.id("a.txt"), false),
        Err(Error::FileMissing)
    ));

    let b = world.id("b.txt");
    let outside = world.dir.path().join("outside");
    write(&outside.join("b.txt"), "secret");
    fs::remove_dir_all(world.inbox.join("sub")).unwrap();
    common::link_folder(&outside, &world.inbox.join("sub"));
    assert!(matches!(
        world.engine.open_for_preview(b, false),
        Err(Error::FileMissing)
    ));
}
