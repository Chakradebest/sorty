//! These use the real Recycle Bin, with files they create and restore
//! themselves: `cargo test -- --ignored`.
#![allow(clippy::unwrap_used, clippy::disallowed_methods)]

mod common;

use common::{World, listing, read, write};
use sorty_core::{Decision, Error, FileState, UndoFailure};

#[test]
#[ignore = "uses the real Recycle Bin"]
fn trash_undo_and_redo() {
    let world = World::new(&["a.txt"]);
    let id = world.id("a.txt");
    world.engine.decide(id, Decision::Later).unwrap();
    world.engine.trash(id).unwrap();
    assert_eq!(world.state("a.txt"), FileState::Trashed);
    assert_eq!(listing(&world.inbox), [""; 0]);
    world.engine.undo().unwrap();
    assert_eq!(world.engine.file(id).unwrap().state, FileState::Later);
    world.engine.redo().unwrap();

    write(&world.inbox.join("a.txt"), "newer");
    let refused = world.engine.undo();
    assert!(
        matches!(refused, Err(Error::CannotUndo(UndoFailure::NameTaken))),
        "{refused:?}"
    );
    assert_eq!(read(world.inbox.join("a.txt")), "newer");

    std::fs::remove_file(world.inbox.join("a.txt")).unwrap();
    world.engine.undo().unwrap();
    assert_eq!(read(world.inbox.join("a.txt")), "a.txt");
}

#[test]
#[ignore = "uses the real Recycle Bin"]
fn a_batch_is_one_undo() {
    let world = World::new(&["a.txt", "b.txt"]);
    let ids = [world.id("a.txt"), world.id("b.txt")];
    let summary = world.engine.summarize(&ids).unwrap();
    let results = world.engine.trash_many(&ids, Some(summary)).unwrap();
    assert!(results.iter().all(|(_, result)| result.is_ok()));
    assert_eq!(listing(&world.inbox), [""; 0]);
    world.engine.undo().unwrap();
    assert_eq!(listing(&world.inbox), ["a.txt", "b.txt"]);
}

#[test]
#[ignore = "uses the real Recycle Bin"]
fn duplicates_leave_one_copy() {
    let world = World::new(&[]);
    for name in ["1.txt", "2.txt", "3.txt"] {
        write(&world.inbox.join(name), "the same");
    }
    world.scan();
    let never = std::sync::atomic::AtomicBool::new(false);
    let group = &world.engine.duplicates(&never, |_, _| {}).unwrap()[0];
    let ids: Vec<i64> = group.files[1..].iter().map(|file| file.id).collect();
    let summary = world.engine.summarize(&ids).unwrap();
    let results = world.engine.trash_duplicates(&ids, Some(summary)).unwrap();
    assert!(
        results.iter().all(|(_, result)| result.is_ok()),
        "{results:?}"
    );
    assert_eq!(listing(&world.inbox).len(), 1);
    world.engine.undo().unwrap();
    assert_eq!(listing(&world.inbox).len(), 3);
}
