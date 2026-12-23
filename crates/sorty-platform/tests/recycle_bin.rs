//! These use the real Recycle Bin, with files they create themselves, so they
//! only run when asked: `cargo test -- --ignored`.
#![cfg(windows)]
#![allow(clippy::unwrap_used, clippy::disallowed_methods)]

use std::fs;

use sorty_platform::{OpenFile, RecycleError, Recycled, RestoreError, recycle, restore};

fn discard(item: &Recycled) {
    OpenFile::open(&item.path)
        .unwrap()
        .delete_permanently()
        .unwrap();
    let name = item
        .path
        .file_name()
        .unwrap()
        .to_string_lossy()
        .replace("$R", "$I");
    let record = item.path.with_file_name(name);
    OpenFile::open(&record)
        .unwrap()
        .delete_permanently()
        .unwrap();
}

#[test]
#[ignore = "uses the real Recycle Bin"]
fn restores_exactly_the_right_file() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("sorty test ü.txt");
    // Two files with the same name and place, recycled one after the other.
    fs::write(&path, "first").unwrap();
    fs::write(dir.path().join("sorty test ü.txt:Zone.Identifier"), "mark").unwrap();
    let before = OpenFile::open(&path).unwrap().snapshot().unwrap();
    let first = recycle(&path).unwrap();
    assert!(!path.exists());
    fs::write(&path, "second").unwrap();
    let second = recycle(&path).unwrap();

    restore(&first, &path).unwrap();

    assert_eq!(fs::read_to_string(&path).unwrap(), "first");
    let mark = dir.path().join("sorty test ü.txt:Zone.Identifier");
    assert_eq!(fs::read_to_string(mark).unwrap(), "mark");
    assert_eq!(OpenFile::open(&path).unwrap().snapshot().unwrap(), before);
    assert!(!first.path.exists());

    // The name is taken now, so the second one stays in the bin.
    assert!(matches!(
        restore(&second, &path),
        Err(RestoreError::NameTaken)
    ));
    assert_eq!(fs::read_to_string(&path).unwrap(), "first");
    assert!(second.path.exists());
    discard(&second);
    assert!(matches!(
        restore(&second, &path),
        Err(RestoreError::NotInRecycleBin)
    ));
}

#[test]
#[ignore = "uses the real Recycle Bin"]
fn refuses_when_the_original_folder_is_gone() {
    let dir = tempfile::tempdir().unwrap();
    let folder = dir.path().join("inner");
    fs::create_dir(&folder).unwrap();
    let path = folder.join("sorty test.txt");
    fs::write(&path, "x").unwrap();
    let item = recycle(&path).unwrap();
    fs::remove_dir(&folder).unwrap();
    assert!(matches!(
        restore(&item, &path),
        Err(RestoreError::OriginalFolderMissing)
    ));
    discard(&item);
}

#[test]
#[ignore = "uses the real Recycle Bin"]
fn leaves_files_it_cannot_recycle() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("in use.txt");
    fs::write(&path, "x").unwrap();
    let open =
        std::os::windows::fs::OpenOptionsExt::share_mode(fs::OpenOptions::new().read(true), 0)
            .open(&path)
            .unwrap();
    assert_eq!(recycle(&path), Err(RecycleError::InUse));
    drop(open);
    assert_eq!(fs::read_to_string(&path).unwrap(), "x");

    let long = (0..6).fold(dir.path().to_path_buf(), |path, _| {
        path.join("d".repeat(45))
    });
    let long = sorty_platform::extended(&long);
    fs::create_dir_all(&long).unwrap();
    let deep = long.join("deep.txt");
    fs::write(&deep, "x").unwrap();
    match recycle(&deep) {
        Ok(item) => {
            restore(&item, &deep).unwrap();
            println!("long path: recycled and restored");
        }
        Err(error) => println!("long path: refused with {error:?}"),
    }
    assert_eq!(fs::read_to_string(&deep).unwrap(), "x");
}
