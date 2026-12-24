//! Folders inside folders, their sizes, and grouping.
#![allow(clippy::unwrap_used, clippy::disallowed_methods)]

mod common;

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::AtomicBool;

use common::{World, write};
use sorty_core::{
    Decision, Error, FileFilter, FileState, FolderSize, Group, PageRequest, QueueRequest,
    ReviewGroup, ReviewOrder, Settings, Sort,
};

fn sizes(world: &World, within: &str) -> BTreeMap<PathBuf, FolderSize> {
    let found = Mutex::new(BTreeMap::new());
    world
        .engine
        .measure_subfolders(
            world.folder,
            Path::new(within),
            &AtomicBool::new(false),
            |path, size| {
                found.lock().unwrap().insert(path, size);
            },
        )
        .unwrap();
    found.into_inner().unwrap()
}

#[test]
fn measures_everything_a_folder_holds() {
    let world = World::new(&["top.txt", "a/12345.txt", "a/deep/er/123.txt"]);
    write(&world.inbox.join("a/hidden.txt"), "0123456789");
    common::hide(&world.inbox.join("a/hidden.txt"));
    fs::create_dir(world.inbox.join("empty")).unwrap();
    // Not scanned: the size is what is on the disk, not what Sorty knows.
    write(&world.inbox.join("a/deep/new.txt"), "new");
    let found = sizes(&world, "");
    // The stand-in files hold their own path.
    let known = ("a/12345.txt".len() + "a/deep/er/123.txt".len()) as u64;
    let expected = FolderSize {
        bytes: known + 10 + 3,
        files: 4,
        complete: true,
    };
    assert_eq!(found[Path::new("a")], expected);
    assert_eq!((found[Path::new("empty")].files, found.len()), (0, 2));
    let deep = Path::new("a").join("deep");
    assert_eq!(sizes(&world, "a")[&deep].files, 2);
}

#[test]
fn stops_measuring_when_asked() {
    let world = World::new(&["a/one.txt"]);
    let cancel = AtomicBool::new(true);
    let result =
        world
            .engine
            .measure_subfolders(world.folder, Path::new(""), &cancel, |path, _| {
                panic!("measured {path:?}")
            });
    assert!(matches!(result, Err(Error::Cancelled)));
}

#[test]
fn never_looks_outside_the_folder() {
    let world = World::new(&["a/one.txt"]);
    for outside in ["..", "a/../..", "missing"] {
        let result = world.engine.subfolders(world.folder, Path::new(outside));
        assert!(
            matches!(result, Err(Error::FolderUnavailable)),
            "{outside}: {result:?}"
        );
    }
    let elsewhere = fs::canonicalize(&world.sorted).unwrap();
    assert!(world.engine.subfolders(world.folder, &elsewhere).is_err());
}

#[test]
fn lists_folders_with_what_is_left_in_them() {
    let world = World::new(&["b 10/1.txt", "b 9/2.txt", "b 9/c/3.txt"]);
    fs::create_dir(world.inbox.join("a")).unwrap();
    world
        .engine
        .decide(world.id("b 9/2.txt"), Decision::Keep)
        .unwrap();
    let found = world
        .engine
        .subfolders(world.folder, Path::new(""))
        .unwrap();
    let found: Vec<_> = found
        .iter()
        .map(|folder| (folder.path.to_str().unwrap(), folder.files, folder.pending))
        .collect();
    assert_eq!(found, [("a", 0, 0), ("b 9", 2, 1), ("b 10", 1, 1)]);
}

/// Every way of sorting and grouping: the groups must describe exactly the stretches
/// of the list, or a header would stand above the wrong files.
#[test]
fn groups_match_the_order_of_the_files() {
    let world = World::new(&[
        "photo.jpg",
        "Photo.png",
        "2 notes.txt",
        "10 notes.txt",
        "_x.zip",
        "a/clip.mp4",
        "a/z/song.mp3",
        "a b/song.mp3",
        "01/one.txt",
        "1/two.txt",
        "big.bin",
    ]);
    fs::write(world.inbox.join("big.bin"), vec![0; 3 << 20]).unwrap();
    world.scan();
    world
        .engine
        .decide(world.id("photo.jpg"), Decision::Later)
        .unwrap();
    let everything = FileFilter {
        folder_id: Some(world.folder),
        recursive: true,
        ..FileFilter::default()
    };
    let list = |request: &PageRequest| world.engine.page(request).unwrap().files;
    for group in [
        Group::Kind,
        Group::Type,
        Group::Date,
        Group::Size,
        Group::Name,
        Group::Folder,
        Group::Status,
    ] {
        for sort in [
            Sort::Modified,
            Sort::Created,
            Sort::Size,
            Sort::Name,
            Sort::Type,
        ] {
            for descending in [false, true] {
                let mut request = PageRequest {
                    filter: everything.clone(),
                    sort,
                    descending,
                    group,
                    limit: 100,
                    ..PageRequest::default()
                };
                let mut dates: Vec<u64> = list(&request).iter().map(|f| f.modified).collect();
                dates.sort_unstable();
                request.days = vec![dates[8], dates[4]];

                let files = list(&request);
                let groups = world.engine.groups(&request).unwrap();
                assert_eq!(files.len(), 11);
                assert!(group == Group::Date || groups.len() > 1);
                let mut start = 0;
                for found in &groups {
                    let end = start + found.files as usize;
                    let part = &files[start..end];
                    let bytes: u64 = part.iter().map(|file| file.size).sum();
                    assert_eq!(bytes, found.bytes, "{group:?} by {sort:?}: {found:?}");
                    if let Some((root, folder)) = &found.folder {
                        for file in part {
                            assert_eq!(file.path.parent().unwrap(), root.join(folder));
                        }
                    }
                    start = end;
                }
                assert_eq!(start, files.len());
            }
        }
    }
    let keys = |group, sort, descending| {
        let request = PageRequest {
            filter: everything.clone(),
            sort,
            descending,
            group,
            ..PageRequest::default()
        };
        let groups = world.engine.groups(&request).unwrap();
        groups
            .into_iter()
            .map(|group| group.key)
            .collect::<Vec<_>>()
    };
    assert_eq!(
        keys(Group::Kind, Sort::Name, false),
        ["0", "1", "2", "3", "4", "7"]
    );
    assert_eq!(keys(Group::Status, Sort::Name, false), ["0", "1"]);
    // The largest first, unless the list itself goes from small to large.
    assert_eq!(keys(Group::Size, Sort::Name, false), ["3", "4"]);
    assert_eq!(keys(Group::Size, Sort::Size, false), ["4", "3"]);
    assert_eq!(keys(Group::None, Sort::Name, false), [""; 0]);
}

#[test]
fn reviews_folder_by_folder_or_kind_by_kind() {
    let world = World::new(&["b.txt", "a.jpg", "sub/c.jpg", "sub/a.txt"]);
    let order = |group| {
        world
            .engine
            .set_settings(Settings {
                order: ReviewOrder::Name,
                group,
                include_hidden: false,
            })
            .unwrap();
        assert_eq!(world.engine.settings().unwrap().group, group);
        let queue = world.engine.queue(&QueueRequest {
            filter: FileFilter::default(),
            state: FileState::Pending,
            skipped: vec![],
            first: None,
            limit: 10,
        });
        let name = |path: &Path| path.file_name().unwrap().to_str().unwrap().to_owned();
        let files = queue.unwrap().files;
        files
            .iter()
            .map(|file| name(&file.path))
            .collect::<Vec<_>>()
    };
    assert_eq!(
        order(ReviewGroup::None),
        ["a.jpg", "a.txt", "b.txt", "c.jpg"]
    );
    assert_eq!(
        order(ReviewGroup::Folder),
        ["a.jpg", "b.txt", "a.txt", "c.jpg"]
    );
    assert_eq!(
        order(ReviewGroup::Kind),
        ["a.jpg", "c.jpg", "a.txt", "b.txt"]
    );
}
