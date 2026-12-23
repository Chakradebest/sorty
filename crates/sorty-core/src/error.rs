use std::io;

use sorty_platform::RecycleError;

pub type Result<T, E = Error> = std::result::Result<T, E>;

/// Why something didn't happen. Unless a variant says otherwise, the user's
/// files are as they were.
#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("something with that name already exists; {suggestion} is free")]
    NameTaken { suggestion: String },
    #[error("the file changed since it was shown")]
    FileChanged,
    #[error("the file is no longer there")]
    FileMissing,
    #[error("another program is using the file")]
    InUse,
    #[error("Windows denied access")]
    AccessDenied,
    #[error("the file is already in that folder")]
    AlreadyThere,
    #[error("Windows couldn't move the file to the Recycle Bin: {0:?}")]
    CannotRecycle(RecycleError),
    #[error("not enough space: {needed} bytes needed, {available} available")]
    NotEnoughSpace { needed: u64, available: u64 },
    #[error("the destination drive can't hold a file this large")]
    TooLargeForDrive,
    #[error("the copy didn't match the original and was removed")]
    CopyMismatch,
    #[error("can't undo: {0:?}")]
    CannotUndo(UndoFailure),
    /// No other identical file is left, so this one stays.
    #[error("this is the last copy")]
    LastCopy,
    /// The files changed since the plan was shown.
    #[error("the plan is out of date")]
    PlanExpired,
    #[error("nothing to undo or redo")]
    NothingToUndo,
    #[error("the file is online only; reading it would download it")]
    Online,
    #[error("the folder isn't available")]
    FolderUnavailable,
    #[error("the folder can't be added: {0:?}")]
    FolderRefused(FolderRefusal),
    #[error("invalid name: {0:?}")]
    InvalidName(NameProblem),
    /// Several files need the user's agreement to exactly this many and this size.
    #[error("{count} files, {bytes} bytes need confirmation")]
    NotConfirmed { count: u64, bytes: u64 },
    #[error("cancelled")]
    Cancelled,
    #[error("no such item: {0}")]
    Unknown(&'static str),
    #[error("database: {0}")]
    Database(#[from] rusqlite::Error),
    #[error("{0}")]
    Io(io::Error),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum UndoFailure {
    /// The original name is in use by something else now.
    NameTaken,
    /// The Recycle Bin was emptied, or the file was restored by hand.
    NotInRecycleBin,
    /// The file isn't where Sorty put it, or isn't the same file.
    FileMoved,
    OriginalFolderMissing,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum FolderRefusal {
    WholeDrive,
    SystemFolder,
    /// A user's home folder: allowed, once the user confirms it.
    NeedsConfirmation,
    /// Already covered by this folder, which includes its subfolders.
    CoveredBy(i64),
    /// Contains this folder, which would then be indexed twice.
    Contains(i64),
    NotAFolder,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum NameProblem {
    Empty,
    Character(char),
    /// `CON`, `NUL` and the like.
    Reserved,
    /// Windows drops a final dot or space.
    Ending,
    TooLong,
}

impl From<io::Error> for Error {
    fn from(error: io::Error) -> Self {
        const SHARING_VIOLATION: i32 = 32;
        const LOCK_VIOLATION: i32 = 33;
        const FILE_TOO_LARGE: i32 = 223;
        match error.raw_os_error() {
            Some(SHARING_VIOLATION | LOCK_VIOLATION) => return Self::InUse,
            Some(FILE_TOO_LARGE) => return Self::TooLargeForDrive,
            _ => {}
        }
        match error.kind() {
            io::ErrorKind::NotFound => Self::FileMissing,
            io::ErrorKind::PermissionDenied => Self::AccessDenied,
            _ => Self::Io(error),
        }
    }
}
