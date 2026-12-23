//! Checking, moving and copying single files.
//!
//! These systems move by path, not through an open file, so another program could
//! swap the file in the instant between the check and the move. The identity is
//! compared right before the move to make that as unlikely as it can be.

use std::ffi::CString;
use std::fs::{self, File, FileTimes, Metadata, OpenOptions};
use std::io;
use std::os::unix::ffi::OsStrExt;
use std::os::unix::fs::{MetadataExt, OpenOptionsExt};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError};

/// Identifies a file on its volume, whatever its name.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct FileId {
    pub volume: u64,
    pub file: [u8; 16],
}

/// What a file looked like at one moment.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Snapshot {
    pub id: Option<FileId>,
    pub size: u64,
    /// 100 ns intervals since 1601, as on Windows, so the database is the same.
    pub created: u64,
    pub modified: u64,
}

pub struct OpenFile {
    file: File,
    /// Where it is now, which changes when this moves it.
    path: Mutex<PathBuf>,
}

/// Seconds from 1601 to 1970.
const EPOCH: i64 = 11_644_473_600;

fn intervals(seconds: i64, nanoseconds: i64) -> u64 {
    let whole = seconds.saturating_add(EPOCH).max(0) as u64;
    whole
        .saturating_mul(10_000_000)
        .saturating_add(nanoseconds.max(0) as u64 / 100)
}

/// Created and modified, in the units of [`Snapshot`]. Without a creation date,
/// the modified one stands in, because the last status change would alter with
/// every move.
pub fn times(metadata: &Metadata) -> (u64, u64) {
    let modified = intervals(metadata.mtime(), metadata.mtime_nsec());
    let created = metadata
        .created()
        .ok()
        .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
        .map_or(modified, |since| {
            intervals(since.as_secs() as i64, i64::from(since.subsec_nanos()))
        });
    (created, modified)
}

fn identify(metadata: &Metadata) -> FileId {
    let mut file = [0; 16];
    file[..8].copy_from_slice(&metadata.ino().to_le_bytes());
    // A deleted file's number goes to the next new one, so it isn't enough by itself.
    // Moving within a volume keeps the date.
    if metadata.created().is_ok() {
        file[8..].copy_from_slice(&times(metadata).0.to_le_bytes());
    }
    FileId {
        volume: metadata.dev(),
        file,
    }
}

impl OpenFile {
    /// Opens a file to check and move it. Other programs may keep using it.
    ///
    /// # Errors
    ///
    /// Fails if the file is missing or protected, or is a link.
    pub fn open(path: &Path) -> io::Result<Self> {
        // Without waiting, or a named pipe would block until something writes to it.
        let file = OpenOptions::new()
            .read(true)
            .custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK)
            .open(path)?;
        Ok(Self {
            file,
            path: Mutex::new(path.to_path_buf()),
        })
    }

    /// As [`OpenFile::open`]. These systems have no lock that every program respects,
    /// so callers compare snapshots before they rely on the contents.
    ///
    /// # Errors
    ///
    /// As [`OpenFile::open`].
    pub fn open_locked(path: &Path) -> io::Result<Self> {
        Self::open(path)
    }

    /// # Errors
    ///
    /// As [`OpenFile::open`].
    pub fn open_to_read(path: &Path) -> io::Result<Self> {
        Self::open(path)
    }

    /// # Errors
    ///
    /// Fails if the file's details can't be read.
    pub fn snapshot(&self) -> io::Result<Snapshot> {
        let metadata = self.file.metadata()?;
        let (created, modified) = times(&metadata);
        Ok(Snapshot {
            id: Some(identify(&metadata)),
            size: metadata.len(),
            created,
            modified,
        })
    }

    pub fn reader(&self) -> &File {
        &self.file
    }

    /// Moves or renames this file within its volume, as one step. Fails with
    /// `AlreadyExists` if anything has that name, and with `CrossesDevices` for
    /// another volume. Either way, nothing changes.
    ///
    /// # Errors
    ///
    /// As above, or if the system refuses the move.
    pub fn rename_to(&self, destination: &Path) -> io::Result<()> {
        let mut path = self.path.lock().unwrap_or_else(PoisonError::into_inner);
        self.check_still_at(&path)?;
        rename_new(&path, destination)?;
        *path = destination.to_path_buf();
        Ok(())
    }

    /// Permanently deletes this file. The only callers are the end of a verified
    /// copy, and the removal of files Sorty made itself.
    ///
    /// # Errors
    ///
    /// Fails if the system refuses; the file then still exists.
    #[allow(clippy::disallowed_methods)]
    pub fn delete_permanently(self) -> io::Result<()> {
        let path = self.path.lock().unwrap_or_else(PoisonError::into_inner);
        self.check_still_at(&path)?;
        fs::remove_file(&*path)
    }

    fn check_still_at(&self, path: &Path) -> io::Result<()> {
        let now = fs::symlink_metadata(path)?;
        if identify(&now) == identify(&self.file.metadata()?) {
            Ok(())
        } else {
            Err(io::ErrorKind::NotFound.into())
        }
    }
}

fn c_path(path: &Path) -> io::Result<CString> {
    CString::new(path.as_os_str().as_bytes()).map_err(|_| io::ErrorKind::InvalidFilename.into())
}

/// The system's own rename replaces what is there. This one refuses.
pub(super) fn rename_new(from: &Path, to: &Path) -> io::Result<()> {
    let (old, new) = (c_path(from)?, c_path(to)?);
    // SAFETY: Both strings are null-terminated and outlive the call.
    #[cfg(target_os = "macos")]
    let result = unsafe { libc::renamex_np(old.as_ptr(), new.as_ptr(), libc::RENAME_EXCL) };
    // SAFETY: As above. The system call itself, because older C libraries lack a wrapper.
    #[cfg(not(target_os = "macos"))]
    let result = unsafe {
        libc::syscall(
            libc::SYS_renameat2,
            libc::AT_FDCWD,
            old.as_ptr(),
            libc::AT_FDCWD,
            new.as_ptr(),
            libc::RENAME_NOREPLACE,
        )
    };
    if result == 0 {
        return Ok(());
    }
    let error = io::Error::last_os_error();
    match error.raw_os_error() {
        // Some file systems, such as network ones, can't promise not to replace.
        Some(libc::EINVAL | libc::ENOSYS | libc::ENOTSUP) => link_new(from, to, error),
        _ => Err(error),
    }
}

/// A second name can't be made where one exists, so this can't replace either.
#[allow(clippy::disallowed_methods)]
fn link_new(from: &Path, to: &Path, refused: io::Error) -> io::Result<()> {
    match fs::hard_link(from, to) {
        Ok(()) => fs::remove_file(from),
        Err(error) if error.kind() == io::ErrorKind::AlreadyExists => Err(error),
        Err(_) => Err(refused),
    }
}

/// Copies a file with its dates and permissions. Fails with `AlreadyExists` if the
/// destination exists. The data is on disk on return.
///
/// # Errors
///
/// As above, or if reading or writing fails. A partial copy may remain.
pub fn copy_new(source: &Path, destination: &Path) -> io::Result<()> {
    #[cfg_attr(target_os = "macos", allow(unused_mut))]
    let mut from = OpenFile::open(source)?.file;
    #[cfg_attr(target_os = "macos", allow(unused_mut))]
    let mut to = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(destination)?;
    #[cfg(target_os = "macos")]
    {
        use std::os::fd::AsRawFd;
        /// Access rules, details, extra attributes and data, from `copyfile.h`.
        const COPYFILE_ALL: libc::copyfile_flags_t = 0b1111;
        // Finder's own copy, which keeps tags and other extras.
        // SAFETY: Both files are open, and no state is passed.
        let result = unsafe {
            libc::fcopyfile(
                from.as_raw_fd(),
                to.as_raw_fd(),
                std::ptr::null_mut(),
                COPYFILE_ALL,
            )
        };
        if result != 0 {
            return Err(io::Error::last_os_error());
        }
    }
    #[cfg(not(target_os = "macos"))]
    io::copy(&mut from, &mut to)?;
    let original = from.metadata()?;
    let mut dates = FileTimes::new().set_modified(original.modified()?);
    if let Ok(accessed) = original.accessed() {
        dates = dates.set_accessed(accessed);
    }
    #[cfg(target_os = "macos")]
    if let Ok(created) = original.created() {
        use std::os::macos::fs::FileTimesExt;
        dates = dates.set_created(created);
    }
    to.set_permissions(original.permissions())?;
    to.set_times(dates)?;
    to.sync_all()
}

/// Bytes the current user can still write to the volume holding `folder`.
///
/// # Errors
///
/// Fails if the volume isn't available.
pub fn free_space(folder: &Path) -> io::Result<u64> {
    let folder = c_path(folder)?;
    // SAFETY: An all-zero statvfs is valid, and the call fills it in.
    let mut details: libc::statvfs = unsafe { std::mem::zeroed() };
    // SAFETY: The string is null-terminated, and `details` outlives the call.
    if unsafe { libc::statvfs(folder.as_ptr(), &mut details) } != 0 {
        return Err(io::Error::last_os_error());
    }
    // The types of these fields differ between systems.
    #[allow(clippy::unnecessary_cast, clippy::useless_conversion)]
    Ok(u64::from(details.f_bavail) * details.f_frsize as u64)
}

/// True if reading the contents would download them, as with iCloud files that
/// aren't kept on this Mac.
pub fn is_cloud_only(metadata: &Metadata) -> bool {
    #[cfg(target_os = "macos")]
    {
        use std::os::macos::fs::MetadataExt;
        const SF_DATALESS: u32 = 0x4000_0000;
        metadata.st_flags() & SF_DATALESS != 0
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = metadata;
        false
    }
}
