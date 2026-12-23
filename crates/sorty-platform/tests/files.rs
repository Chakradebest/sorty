#![cfg(windows)]
#![allow(clippy::unwrap_used, clippy::disallowed_methods)]

use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};

use sorty_platform::{OpenFile, copy_new, extended};
use tempfile::TempDir;

fn folder() -> (TempDir, PathBuf) {
    let folder = tempfile::tempdir().unwrap();
    let path = folder.path().to_path_buf();
    (folder, path)
}

fn write(path: &Path, text: &str) -> PathBuf {
    fs::write(path, text).unwrap();
    path.to_path_buf()
}

#[test]
fn rename_never_replaces() {
    let (_guard, dir) = folder();
    let source = write(&dir.join("a.txt"), "source");
    let taken = write(&dir.join("b.txt"), "precious");

    let error = OpenFile::open(&source)
        .unwrap()
        .rename_to(&taken)
        .unwrap_err();

    assert_eq!(error.kind(), ErrorKind::AlreadyExists);
    assert_eq!(fs::read_to_string(source).unwrap(), "source");
    assert_eq!(fs::read_to_string(taken).unwrap(), "precious");
}

#[test]
fn rename_never_replaces_a_folder() {
    let (_guard, dir) = folder();
    let source = write(&dir.join("a.txt"), "source");
    fs::create_dir(dir.join("b")).unwrap();
    assert!(
        OpenFile::open(&source)
            .unwrap()
            .rename_to(&dir.join("b"))
            .is_err()
    );
    assert!(source.exists());
}

#[test]
fn rename_keeps_identity_dates_and_streams() {
    let (_guard, dir) = folder();
    let source = write(&dir.join("a.txt"), "x");
    fs::write(dir.join("a.txt:Zone.Identifier"), "[ZoneTransfer]").unwrap();
    let file = OpenFile::open(&source).unwrap();
    let before = file.snapshot().unwrap();
    assert!(before.id.is_some());

    file.rename_to(&dir.join("b.txt")).unwrap();
    drop(file);

    let after = OpenFile::open(&dir.join("b.txt"))
        .unwrap()
        .snapshot()
        .unwrap();
    assert_eq!(before, after);
    let mark = fs::read_to_string(dir.join("b.txt:Zone.Identifier")).unwrap();
    assert_eq!(mark, "[ZoneTransfer]");
}

#[test]
fn rename_can_change_only_the_case() {
    let (_guard, dir) = folder();
    let source = write(&dir.join("photo.JPG"), "x");
    OpenFile::open(&source)
        .unwrap()
        .rename_to(&dir.join("Photo.jpg"))
        .unwrap();
    let name = fs::read_dir(&dir)
        .unwrap()
        .next()
        .unwrap()
        .unwrap()
        .file_name();
    assert_eq!(name, "Photo.jpg");
}

#[test]
fn rename_acts_on_the_checked_file_even_if_the_path_is_swapped() {
    let (_guard, dir) = folder();
    let source = write(&dir.join("a.txt"), "checked");
    let file = OpenFile::open(&source).unwrap();
    // Another program moves the file away and puts a different one there.
    fs::rename(&source, dir.join("elsewhere.txt")).unwrap();
    write(&source, "impostor");

    file.rename_to(&dir.join("moved.txt")).unwrap();

    assert_eq!(
        fs::read_to_string(dir.join("moved.txt")).unwrap(),
        "checked"
    );
    assert_eq!(fs::read_to_string(source).unwrap(), "impostor");
}

#[test]
fn long_paths_and_reserved_names_work() {
    let (_guard, dir) = folder();
    let deep = (0..8).fold(dir, |path, _| path.join("d".repeat(40)));
    fs::create_dir_all(extended(&deep)).unwrap();
    for name in ["plain.txt", "aux.txt", "trailing dot."] {
        let source = extended(&deep.join(name));
        write(&source, name);
        let moved = deep.join(format!("moved {name}"));
        OpenFile::open(&source).unwrap().rename_to(&moved).unwrap();
        assert_eq!(fs::read_to_string(extended(&moved)).unwrap(), name);
    }
}

#[test]
fn locked_file_blocks_writers_and_reads_while_copying() {
    let (_guard, dir) = folder();
    let source = write(&dir.join("a.txt"), "x");
    let locked = OpenFile::open_locked(&source).unwrap();
    assert!(fs::OpenOptions::new().write(true).open(&source).is_err());
    copy_new(&source, &dir.join("copy.txt")).unwrap();
    locked.delete_permanently().unwrap();
    assert!(!source.exists());
}

#[test]
fn copy_never_replaces() {
    let (_guard, dir) = folder();
    let source = write(&dir.join("a.txt"), "source");
    let taken = write(&dir.join("b.txt"), "precious");
    assert_eq!(
        copy_new(&source, &taken).unwrap_err().kind(),
        ErrorKind::AlreadyExists
    );
    assert_eq!(fs::read_to_string(taken).unwrap(), "precious");
}

#[test]
fn copy_keeps_dates_streams_and_read_only() {
    let (_guard, dir) = folder();
    let source = write(&dir.join("a.txt"), "x");
    fs::write(dir.join("a.txt:Zone.Identifier"), "mark").unwrap();
    let before = OpenFile::open(&source).unwrap().snapshot().unwrap();
    std::thread::sleep(std::time::Duration::from_millis(30));
    let mut permissions = fs::metadata(&source).unwrap().permissions();
    permissions.set_readonly(true);
    fs::set_permissions(&source, permissions).unwrap();

    let copy = dir.join("b.txt");
    copy_new(&source, &copy).unwrap();

    let after = OpenFile::open(&copy).unwrap().snapshot().unwrap();
    assert_eq!(
        (before.created, before.modified),
        (after.created, after.modified)
    );
    assert_eq!(
        fs::read_to_string(dir.join("b.txt:Zone.Identifier")).unwrap(),
        "mark"
    );
    assert!(fs::metadata(&copy).unwrap().permissions().readonly());
    OpenFile::open(&source)
        .unwrap()
        .delete_permanently()
        .unwrap();
    OpenFile::open(&copy).unwrap().delete_permanently().unwrap();
}
