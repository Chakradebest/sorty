//! The trash as freedesktop.org specifies it, which file managers share: the file
//! goes to `files`, and a note with the same name in `info` says where it was.

use std::env;
use std::fs::{self, DirBuilder, OpenOptions};
use std::io::{self, Write};
use std::os::unix::ffi::OsStrExt;
use std::os::unix::fs::{DirBuilderExt, MetadataExt};
use std::path::{Path, PathBuf};

use super::file::{FileId, OpenFile};
use crate::trash::{RecycleError, Recycled, RestoreError};

struct Trash {
    folder: PathBuf,
    /// Paths in notes are relative to this, except in the home trash.
    top: Option<PathBuf>,
}

/// Moves a file to the trash, or leaves it untouched.
///
/// # Errors
///
/// See [`RecycleError`].
pub fn recycle(path: &Path) -> Result<Recycled, RecycleError> {
    let file = OpenFile::open(path).map_err(reason)?;
    let trash = trash_for(path).ok_or(RecycleError::NoRecycleBin)?;
    let name = path.file_name().ok_or(RecycleError::UnsupportedPath)?;
    let shown = match &trash.top {
        Some(top) => path.strip_prefix(top).unwrap_or(path),
        None => path,
    };
    let note = format!(
        "[Trash Info]\nPath={}\nDeletionDate={}\n",
        escape(shown),
        local_time()
    );
    for number in 1u32.. {
        let mut unique = name.to_os_string();
        if number > 1 {
            unique.push(format!(".{number}"));
        }
        let record = record_of(&trash.folder, &unique);
        // Whoever makes the note owns the name.
        let mut created = match OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&record)
        {
            Ok(created) => created,
            Err(error) if error.kind() == io::ErrorKind::AlreadyExists => continue,
            Err(error) => return Err(reason(error)),
        };
        let item = trash.folder.join("files").join(&unique);
        let placed = created
            .write_all(note.as_bytes())
            .and_then(|()| file.rename_to(&item));
        match placed {
            Ok(()) => {
                let id = file.snapshot().ok().and_then(|snapshot| snapshot.id);
                return Ok(Recycled { path: item, id });
            }
            Err(error) => {
                discard(&record);
                // A leftover without a note has this name.
                if error.kind() != io::ErrorKind::AlreadyExists {
                    return Err(reason(error));
                }
            }
        }
    }
    Err(RecycleError::UnsupportedPath)
}

/// Puts a file from the trash back under its original name. Never replaces anything.
///
/// # Errors
///
/// See [`RestoreError`]. In every case, the item stays in the trash.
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
        })?;
    if let (Some(folder), Some(name)) = (
        recycled.path.parent().and_then(Path::parent),
        recycled.path.file_name(),
    ) {
        discard(&record_of(folder, name));
    }
    Ok(())
}

/// Looks for a file in the trash it would have gone to. For recovery after a crash.
pub fn find_recycled(original: &Path, id: Option<FileId>) -> Option<Recycled> {
    let id = id?;
    let trash = trash_for(original)?;
    fs::read_dir(trash.folder.join("files"))
        .ok()?
        .flatten()
        .map(|item| item.path())
        .find(|path| {
            let snapshot = OpenFile::open(path).and_then(|file| file.snapshot());
            snapshot.is_ok_and(|snapshot| snapshot.id == Some(id))
        })
        .map(|path| Recycled { path, id: Some(id) })
}

fn record_of(trash: &Path, name: &std::ffi::OsStr) -> PathBuf {
    let mut record = name.to_os_string();
    record.push(".trashinfo");
    trash.join("info").join(record)
}

/// Removes a note of Sorty's own. A stray one is harmless.
fn discard(record: &Path) {
    if let Ok(record) = OpenFile::open(record) {
        let _ = record.delete_permanently();
    }
}

/// The trash on the same volume as the file, so that trashing it is one step.
fn trash_for(path: &Path) -> Option<Trash> {
    let folder = path.parent()?;
    let volume = fs::metadata(folder).ok()?.dev();
    let home = env::var_os("XDG_DATA_HOME")
        .map(PathBuf::from)
        .filter(|path| path.is_absolute())
        .or_else(|| Some(PathBuf::from(env::var_os("HOME")?).join(".local/share")))?
        .join("Trash");
    if prepare(&home).is_some_and(|device| device == volume) {
        return Some(Trash {
            folder: home,
            top: None,
        });
    }
    let top = folder
        .ancestors()
        .take_while(|parent| fs::metadata(parent).is_ok_and(|found| found.dev() == volume))
        .last()?
        .to_path_buf();
    // SAFETY: Takes nothing and can't fail.
    let user = unsafe { libc::getuid() };
    let shared = top.join(".Trash");
    let is_safe = fs::symlink_metadata(&shared)
        .is_ok_and(|found| found.is_dir() && found.mode() & 0o1000 != 0);
    let folder = if is_safe {
        shared.join(user.to_string())
    } else {
        top.join(format!(".Trash-{user}"))
    };
    let device = prepare(&folder)?;
    (device == volume).then_some(Trash {
        folder,
        top: Some(top),
    })
}

/// Makes the two folders if needed and returns the volume they are on.
fn prepare(trash: &Path) -> Option<u64> {
    for part in ["files", "info"] {
        DirBuilder::new()
            .recursive(true)
            .mode(0o700)
            .create(trash.join(part))
            .ok()?;
    }
    // A link could lead the files anywhere.
    let details = fs::symlink_metadata(trash).ok()?;
    details.is_dir().then_some(details.dev())
}

fn escape(path: &Path) -> String {
    let mut text = String::new();
    for byte in path.as_os_str().as_bytes() {
        match byte {
            b'a'..=b'z' | b'A'..=b'Z' | b'0'..=b'9' | b'/' | b'-' | b'_' | b'.' | b'~' => {
                text.push(char::from(*byte));
            }
            _ => text.push_str(&format!("%{byte:02X}")),
        }
    }
    text
}

fn local_time() -> String {
    // SAFETY: An all-zero tm is valid. Both pointers outlive the calls.
    let now = unsafe {
        let seconds = libc::time(std::ptr::null_mut());
        let mut parts: libc::tm = std::mem::zeroed();
        libc::localtime_r(&seconds, &mut parts);
        parts
    };
    format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}",
        now.tm_year + 1900,
        now.tm_mon + 1,
        now.tm_mday,
        now.tm_hour,
        now.tm_min,
        now.tm_sec
    )
}

fn reason(error: io::Error) -> RecycleError {
    match error.kind() {
        io::ErrorKind::PermissionDenied | io::ErrorKind::ReadOnlyFilesystem => {
            RecycleError::AccessDenied
        }
        io::ErrorKind::CrossesDevices => RecycleError::NoRecycleBin,
        io::ErrorKind::InvalidFilename => RecycleError::UnsupportedPath,
        _ => RecycleError::Other(error.raw_os_error().unwrap_or(0)),
    }
}
