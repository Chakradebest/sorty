#![cfg(unix)]
#![allow(clippy::unwrap_used, clippy::disallowed_methods)]

use std::fs;
use std::io::ErrorKind;
use std::os::unix::fs::PermissionsExt;

use sorty_platform::{OpenFile, RestoreError, copy_new, recycle, restore, shell};

#[test]
fn moving_never_replaces() {
    let dir = tempfile::tempdir().unwrap();
    let (a, b) = (dir.path().join("a.txt"), dir.path().join("b.txt"));
    fs::write(&a, "source").unwrap();
    fs::write(&b, "precious").unwrap();
    let error = OpenFile::open(&a).unwrap().rename_to(&b).unwrap_err();
    assert_eq!(error.kind(), ErrorKind::AlreadyExists);
    assert_eq!(
        copy_new(&a, &b).unwrap_err().kind(),
        ErrorKind::AlreadyExists
    );
    assert_eq!(fs::read_to_string(&a).unwrap(), "source");
    assert_eq!(fs::read_to_string(&b).unwrap(), "precious");
}

#[test]
fn a_file_swapped_after_the_check_is_left_alone() {
    let dir = tempfile::tempdir().unwrap();
    let (a, other) = (dir.path().join("a.txt"), dir.path().join("other.txt"));
    fs::write(&a, "checked").unwrap();
    fs::write(&other, "swapped in").unwrap();
    let file = OpenFile::open(&a).unwrap();
    fs::rename(&other, &a).unwrap();
    assert!(file.rename_to(&dir.path().join("b.txt")).is_err());
    assert!(file.delete_permanently().is_err());
    assert_eq!(fs::read_to_string(&a).unwrap(), "swapped in");
}

#[test]
fn links_are_not_followed() {
    let dir = tempfile::tempdir().unwrap();
    let (file, link) = (dir.path().join("a.txt"), dir.path().join("link"));
    fs::write(&file, "x").unwrap();
    std::os::unix::fs::symlink(&file, &link).unwrap();
    assert!(OpenFile::open(&link).is_err());
}

#[test]
fn a_copy_keeps_dates_and_permissions() {
    let dir = tempfile::tempdir().unwrap();
    let (a, b) = (dir.path().join("a"), dir.path().join("b"));
    fs::write(&a, "text").unwrap();
    fs::set_permissions(&a, fs::Permissions::from_mode(0o640)).unwrap();
    let old = std::time::SystemTime::UNIX_EPOCH + std::time::Duration::from_secs(1_000_000_000);
    fs::File::options()
        .write(true)
        .open(&a)
        .unwrap()
        .set_modified(old)
        .unwrap();
    copy_new(&a, &b).unwrap();
    let copy = fs::metadata(&b).unwrap();
    assert_eq!(copy.modified().unwrap(), old);
    assert_eq!(copy.permissions().mode() & 0o777, 0o640);
    assert_eq!(fs::read_to_string(&b).unwrap(), "text");
}

#[test]
#[ignore = "uses the real trash"]
fn the_trash_gives_back_the_right_file() {
    let dir = tempfile::tempdir_in(std::env::var_os("HOME").unwrap()).unwrap();
    let path = dir.path().join("sorty test \u{fc} %.txt");
    fs::write(&path, "first").unwrap();
    let first = recycle(&path).unwrap();
    assert!(!path.exists());
    fs::write(&path, "second").unwrap();
    let second = recycle(&path).unwrap();
    assert_ne!(first.path, second.path);

    fs::write(&path, "in the way").unwrap();
    assert!(matches!(
        restore(&first, &path),
        Err(RestoreError::NameTaken)
    ));
    fs::remove_file(&path).unwrap();
    restore(&first, &path).unwrap();
    assert_eq!(fs::read_to_string(&path).unwrap(), "first");
    assert!(matches!(
        restore(&first, &path),
        Err(RestoreError::NotInRecycleBin)
    ));
    fs::remove_file(&path).unwrap();
    restore(&second, &path).unwrap();
    assert_eq!(fs::read_to_string(&path).unwrap(), "second");
}

#[test]
fn knows_what_can_run() {
    let dir = tempfile::tempdir().unwrap();
    let make = |name: &str, mode| {
        let path = dir.path().join(name);
        fs::write(&path, "").unwrap();
        fs::set_permissions(&path, fs::Permissions::from_mode(mode)).unwrap();
        path
    };
    assert!(shell::is_program(&make("script.sh", 0o644)));
    assert!(shell::is_program(&make("tool", 0o755)));
    assert!(
        !shell::is_program(&make("photo.jpg", 0o755)),
        "as on a USB stick"
    );
    assert!(!shell::is_program(&make("notes", 0o644)));
}
