//! The Mac's Trash. Finder's own call moves the file and says where it went. It
//! fails where there is no Trash, and never deletes.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use objc2_foundation::{NSFileManager, NSString, NSURL};

use super::file::{FileId, OpenFile};
use crate::trash::{RecycleError, Recycled, RestoreError};

/// Moves a file to the Trash, or leaves it untouched.
///
/// # Errors
///
/// See [`RecycleError`].
pub fn recycle(path: &Path) -> Result<Recycled, RecycleError> {
    const NO_PERMISSION: isize = 513;
    const NOT_SUPPORTED: isize = 3328;
    let text = path.to_str().ok_or(RecycleError::UnsupportedPath)?;
    let id = OpenFile::open(path)
        .and_then(|file| file.snapshot())
        .map_err(|_| RecycleError::AccessDenied)?
        .id;
    let url = NSURL::fileURLWithPath(&NSString::from_str(text));
    let mut result = None;
    NSFileManager::defaultManager()
        .trashItemAtURL_resultingItemURL_error(&url, Some(&mut result))
        .map_err(|error| match error.code() {
            NO_PERMISSION => RecycleError::AccessDenied,
            NOT_SUPPORTED => RecycleError::NoRecycleBin,
            other => RecycleError::Other(other as i32),
        })?;
    let place = result
        .and_then(|url| url.path())
        .map(|path| PathBuf::from(path.to_string()))
        .or_else(|| find_recycled(path, id).map(|item| item.path))
        .ok_or(RecycleError::Other(0))?;
    Ok(Recycled { path: place, id })
}

/// Puts a file from the Trash back under its original name. Never replaces anything.
///
/// # Errors
///
/// See [`RestoreError`]. In every case, the item stays in the Trash.
pub fn restore(recycled: &Recycled, original: &Path) -> Result<(), RestoreError> {
    let file = OpenFile::open(&recycled.path).map_err(|error| match error.kind() {
        io::ErrorKind::NotFound => RestoreError::NotInRecycleBin,
        _ => RestoreError::Io(error),
    })?;
    if recycled.id.is_none() || file.snapshot().map_err(RestoreError::Io)?.id != recycled.id {
        return Err(RestoreError::NotInRecycleBin);
    }
    if !original.parent().is_some_and(Path::is_dir) {
        return Err(RestoreError::OriginalFolderMissing);
    }
    file.rename_to(original)
        .map_err(|error| match error.kind() {
            io::ErrorKind::AlreadyExists => RestoreError::NameTaken,
            _ => RestoreError::Io(error),
        })
}

/// Looks for a file in the user's Trash. For recovery after a crash. macOS may not
/// allow it, in which case the user is asked to look.
pub fn find_recycled(_original: &Path, id: Option<FileId>) -> Option<Recycled> {
    let id = id?;
    let trash = PathBuf::from(std::env::var_os("HOME")?).join(".Trash");
    fs::read_dir(trash)
        .ok()?
        .flatten()
        .map(|item| item.path())
        .find(|path| {
            let snapshot = OpenFile::open(path).and_then(|file| file.snapshot());
            snapshot.is_ok_and(|snapshot| snapshot.id == Some(id))
        })
        .map(|path| Recycled { path, id: Some(id) })
}
