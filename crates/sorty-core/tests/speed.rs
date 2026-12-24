//! Measures indexing: `cargo test --release --test speed -- --ignored --nocapture`.
#![allow(clippy::unwrap_used, clippy::disallowed_methods)]

mod common;

use std::cell::Cell;
use std::fs;
use std::sync::atomic::AtomicBool;
use std::time::Instant;

use common::World;
use sorty_core::{Decision, FileState};

#[test]
#[ignore = "creates 100,000 files"]
fn index_100_000_files() {
    let world = World::new(&[]);
    std::thread::scope(|scope| {
        for folder in 0..100 {
            let path = world.inbox.join(format!("folder {folder}"));
            scope.spawn(move || {
                fs::create_dir(&path).unwrap();
                for file in 0..1000 {
                    fs::write(path.join(format!("file number {file}.txt")), b"").unwrap();
                }
            });
        }
    });
    let scan = |label: &str| {
        let start = Instant::now();
        let first = Cell::new(None);
        let summary = world
            .engine
            .scan(world.folder, &AtomicBool::new(false), |_| {
                first.set(first.get().or(Some(start.elapsed())));
            })
            .unwrap();
        println!(
            "{label}: {} files in {:?}, first batch after {:?}",
            summary.files,
            start.elapsed(),
            first.get().unwrap()
        );
    };
    scan("first scan");
    scan("rescan, nothing changed");

    let ids: Vec<i64> = world
        .engine
        .files(world.folder, FileState::Pending, 200)
        .unwrap()
        .iter()
        .map(|file| file.id)
        .collect();
    let start = Instant::now();
    for id in &ids {
        world.engine.decide(*id, Decision::Keep).unwrap();
    }
    println!("keep: {:?} each", start.elapsed() / 200);
    let start = Instant::now();
    for id in &ids {
        world
            .engine
            .move_to(*id, &world.sorted, Some(&format!("{id}.txt")))
            .unwrap();
    }
    println!("move: {:?} each", start.elapsed() / 200);
    let page = |label: &str, text: &str, sort, offset| {
        let filter = sorty_core::FileFilter {
            text: text.into(),
            ..Default::default()
        };
        let request = sorty_core::PageRequest {
            filter,
            sort,
            offset,
            limit: 100,
            ..Default::default()
        };
        let start = Instant::now();
        let page = world.engine.page(&request).unwrap();
        println!("{label}: {} matches in {:?}", page.total, start.elapsed());
    };
    page("list by date", "", sorty_core::Sort::Modified, 0);
    page("list by name, far down", "", sorty_core::Sort::Name, 90_000);
    page("search", "number 77", sorty_core::Sort::Name, 0);
    let start = Instant::now();
    world
        .engine
        .subfolders(world.folder, std::path::Path::new(""))
        .unwrap();
    println!("subfolders: {:?}", start.elapsed());
    for group in [
        sorty_core::Group::Kind,
        sorty_core::Group::Folder,
        sorty_core::Group::Name,
    ] {
        let request = sorty_core::PageRequest {
            group,
            limit: 100,
            ..Default::default()
        };
        let start = Instant::now();
        let groups = world.engine.groups(&request).unwrap().len();
        let counted = start.elapsed();
        world.engine.page(&request).unwrap();
        println!(
            "grouped by {group:?}: {groups} groups in {counted:?}, page in {:?}",
            start.elapsed() - counted
        );
    }
    let start = Instant::now();
    world.engine.folders().unwrap();
    println!("folder list: {:?}", start.elapsed());
}
