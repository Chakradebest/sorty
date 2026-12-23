//! What every system's trash has in common.

use std::io;
use std::path::PathBuf;

use crate::FileId;

/// A file now in the Recycle Bin or trash.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Recycled {
    /// Where the system put it.
    pub path: PathBuf,
    pub id: Option<FileId>,
}

/// Why a file wasn't recycled. In every case, it's still where it was.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RecycleError {
    /// The drive has no Recycle Bin, as with network drives.
    NoRecycleBin,
    /// The user or an administrator turned the Recycle Bin off for this drive.
    TurnedOff,
    TooLarge,
    /// The name or path can't be passed to the system without ambiguity.
    UnsupportedPath,
    InUse,
    AccessDenied,
    /// An error without a specific meaning here, as the system's own code.
    Other(i32),
}

#[derive(Debug)]
pub enum RestoreError {
    /// The Recycle Bin was emptied, or the item was restored by hand.
    NotInRecycleBin,
    /// Something else has the original name now.
    NameTaken,
    OriginalFolderMissing,
    Io(io::Error),
}
