//! Checking, moving and copying single files.
//!
//! [`OpenFile`] holds a file open while it is checked and moved. The move acts
//! on the open file, not on its path, so another program can't swap the file
//! between the check and the move.

use std::fs::{File, FileTimes, Metadata, OpenOptions};
use std::io;
use std::mem::{offset_of, size_of};
use std::os::windows::ffi::OsStrExt;
use std::os::windows::fs::{FileTimesExt, MetadataExt, OpenOptionsExt};
use std::os::windows::io::AsRawHandle;
use std::path::Path;

use windows::Win32::Foundation::{GENERIC_READ, HANDLE};
use windows::Win32::Storage::FileSystem::{
    COPY_FILE_FAIL_IF_EXISTS, COPYFILE2_EXTENDED_PARAMETERS, CopyFile2, DELETE,
    FILE_ATTRIBUTE_OFFLINE, FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS, FILE_ATTRIBUTE_RECALL_ON_OPEN,
    FILE_DISPOSITION_FLAG_DELETE, FILE_DISPOSITION_FLAG_IGNORE_READONLY_ATTRIBUTE,
    FILE_DISPOSITION_FLAG_POSIX_SEMANTICS, FILE_DISPOSITION_INFO_EX,
    FILE_DISPOSITION_INFO_EX_FLAGS, FILE_FLAG_OPEN_REPARSE_POINT, FILE_ID_INFO,
    FILE_READ_ATTRIBUTES, FILE_RENAME_INFO, FILE_SHARE_DELETE, FILE_SHARE_READ, FILE_SHARE_WRITE,
    FileDispositionInfoEx, FileIdInfo, FileRenameInfo, GetDiskFreeSpaceExW,
    GetFileInformationByHandleEx, SetFileInformationByHandle,
};
use windows::core::PCWSTR;

use crate::path::{extended, wide};

/// Identifies a file on its volume, whatever its name.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct FileId {
    pub volume: u64,
    pub file: [u8; 16],
}

/// What a file looked like at one moment.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Snapshot {
    /// `None` on file systems without stable identifiers.
    pub id: Option<FileId>,
    pub size: u64,
    /// 100 ns intervals since 1601, as Windows stores them.
    pub created: u64,
    pub modified: u64,
}

pub struct OpenFile {
    file: File,
}

impl OpenFile {
    /// Opens a file to check and move it. Other programs may keep using it.
    ///
    /// # Errors
    ///
    /// Fails if the file is missing, protected, or locked by another program.
    pub fn open(path: &Path) -> io::Result<Self> {
        let share = FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE;
        Self::open_with(path, DELETE.0 | FILE_READ_ATTRIBUTES.0, share.0)
    }

    /// Opens a file so that nobody can change it until this is dropped.
    ///
    /// # Errors
    ///
    /// As [`OpenFile::open`], and also if another program is writing to it.
    pub fn open_locked(path: &Path) -> io::Result<Self> {
        let share = FILE_SHARE_READ | FILE_SHARE_DELETE;
        Self::open_with(path, DELETE.0 | GENERIC_READ.0, share.0)
    }

    /// Opens a file only to read it. Other programs can still use, move or delete it.
    ///
    /// # Errors
    ///
    /// Fails if the file is missing or can't be read.
    pub fn open_to_read(path: &Path) -> io::Result<Self> {
        let share = FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE;
        Self::open_with(path, GENERIC_READ.0, share.0)
    }

    fn open_with(path: &Path, access: u32, share: u32) -> io::Result<Self> {
        let file = OpenOptions::new()
            .access_mode(access)
            .share_mode(share)
            .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT.0)
            .open(extended(path))?;
        Ok(Self { file })
    }

    /// # Errors
    ///
    /// Fails if the file's details can't be read.
    pub fn snapshot(&self) -> io::Result<Snapshot> {
        let metadata = self.file.metadata()?;
        Ok(Snapshot {
            id: self.id(),
            size: metadata.file_size(),
            created: metadata.creation_time(),
            modified: metadata.last_write_time(),
        })
    }

    /// For reading the contents. Needs [`OpenFile::open_locked`].
    pub fn reader(&self) -> &File {
        &self.file
    }

    fn handle(&self) -> HANDLE {
        HANDLE(self.file.as_raw_handle())
    }

    fn id(&self) -> Option<FileId> {
        let mut info = FILE_ID_INFO::default();
        // SAFETY: The handle is open, and the buffer is a FILE_ID_INFO of the
        // size passed.
        unsafe {
            GetFileInformationByHandleEx(
                self.handle(),
                FileIdInfo,
                (&raw mut info).cast(),
                size_of::<FILE_ID_INFO>() as u32,
            )
        }
        .ok()?;
        Some(FileId {
            volume: info.VolumeSerialNumber,
            file: info.FileId.Identifier,
        })
    }

    /// Moves or renames this file within its volume, as one step. Fails with
    /// `AlreadyExists` if anything has that name, and with `CrossesDevices` for
    /// another volume. Either way, nothing changes.
    ///
    /// # Errors
    ///
    /// As above, or if Windows refuses the move.
    pub fn rename_to(&self, destination: &Path) -> io::Result<()> {
        let name: Vec<u16> = extended(destination).as_os_str().encode_wide().collect();
        let name_bytes = size_of_val(name.as_slice());
        let size = offset_of!(FILE_RENAME_INFO, FileName) + name_bytes + size_of::<u16>();
        // u64 elements give the buffer the alignment the structure needs.
        let mut buffer = vec![0u64; size.max(size_of::<FILE_RENAME_INFO>()).div_ceil(8)];
        let info = buffer.as_mut_ptr().cast::<FILE_RENAME_INFO>();

        // SAFETY: The buffer is aligned, zeroed (so ReplaceIfExists is false and
        // RootDirectory is null) and large enough for the header, the name and a
        // terminator.
        unsafe {
            (*info).FileNameLength = name_bytes as u32;
            (&raw mut (*info).FileName)
                .cast::<u16>()
                .copy_from_nonoverlapping(name.as_ptr(), name.len());
            SetFileInformationByHandle(self.handle(), FileRenameInfo, info.cast(), size as u32)?;
        }
        Ok(())
    }

    /// Permanently deletes this file. The only callers are the end of a verified
    /// copy, and the removal of files Sorty made itself.
    ///
    /// # Errors
    ///
    /// Fails if Windows refuses; the file then still exists.
    pub fn delete_permanently(self) -> io::Result<()> {
        let flags = FILE_DISPOSITION_FLAG_DELETE.0
            | FILE_DISPOSITION_FLAG_POSIX_SEMANTICS.0
            | FILE_DISPOSITION_FLAG_IGNORE_READONLY_ATTRIBUTE.0;
        let info = FILE_DISPOSITION_INFO_EX {
            Flags: FILE_DISPOSITION_INFO_EX_FLAGS(flags),
        };
        // SAFETY: The handle is open with DELETE access, and the buffer is a
        // FILE_DISPOSITION_INFO_EX of the size passed.
        unsafe {
            SetFileInformationByHandle(
                self.handle(),
                FileDispositionInfoEx,
                (&raw const info).cast(),
                size_of::<FILE_DISPOSITION_INFO_EX>() as u32,
            )?;
        }
        Ok(())
    }
}

/// Copies a file with its dates, attributes and extra streams. Fails with
/// `AlreadyExists` if the destination exists. The data is on disk on return.
///
/// # Errors
///
/// As above, or if reading or writing fails. A partial copy may remain.
pub fn copy_new(source: &Path, destination: &Path) -> io::Result<()> {
    let from = wide(extended(source).as_os_str());
    let to = wide(extended(destination).as_os_str());
    let options = COPYFILE2_EXTENDED_PARAMETERS {
        dwSize: size_of::<COPYFILE2_EXTENDED_PARAMETERS>() as u32,
        dwCopyFlags: COPY_FILE_FAIL_IF_EXISTS,
        ..Default::default()
    };
    // SAFETY: Both strings are null-terminated and outlive the call, as do the
    // options.
    unsafe { CopyFile2(PCWSTR(from.as_ptr()), PCWSTR(to.as_ptr()), Some(&options))? };

    // CopyFile2 keeps the modified date but not the created one.
    let original = std::fs::metadata(extended(source))?;
    let times = FileTimes::new()
        .set_created(original.created()?)
        .set_modified(original.modified()?);
    let copy = OpenOptions::new()
        .access_mode(windows::Win32::Storage::FileSystem::FILE_GENERIC_WRITE.0)
        .open(extended(destination))
        .or_else(|error| open_read_only_for_times(destination, error))?;
    copy.set_times(times)?;
    // Fails without write access to the data, which a read-only copy lacks.
    if !original.permissions().readonly() {
        copy.sync_all()?;
    }
    Ok(())
}

/// A read-only file can't be opened for writing, but its dates can be set.
fn open_read_only_for_times(path: &Path, error: io::Error) -> io::Result<File> {
    if error.kind() != io::ErrorKind::PermissionDenied {
        return Err(error);
    }
    OpenOptions::new()
        .access_mode(windows::Win32::Storage::FileSystem::FILE_WRITE_ATTRIBUTES.0)
        .open(extended(path))
}

/// Bytes the current user can still write to the volume holding `folder`.
///
/// # Errors
///
/// Fails if the volume isn't available.
pub fn free_space(folder: &Path) -> io::Result<u64> {
    let folder = wide(extended(folder).as_os_str());
    let mut free = 0u64;
    // SAFETY: The string is null-terminated, and `free` outlives the call.
    unsafe { GetDiskFreeSpaceExW(PCWSTR(folder.as_ptr()), Some(&mut free), None, None)? };
    Ok(free)
}

/// True if reading the contents would download them, as with OneDrive files
/// that aren't kept on this PC.
pub fn is_cloud_only(metadata: &Metadata) -> bool {
    let remote = FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS
        | FILE_ATTRIBUTE_RECALL_ON_OPEN
        | FILE_ATTRIBUTE_OFFLINE;
    metadata.file_attributes() & remote.0 != 0
}

/// Created and modified, in the units of [`Snapshot`].
pub fn times(metadata: &Metadata) -> (u64, u64) {
    (metadata.creation_time(), metadata.last_write_time())
}
