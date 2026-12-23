//! Moving one file from one path to another, within a drive or between drives.

use std::io::{self, Read};
use std::path::{Path, PathBuf};

use sorty_platform::{FileId, OpenFile, copy_new, free_space};

use crate::names::name_taken;
use crate::{Engine, Error, Result, Step};

const PREFIX: &str = ".sorty-";
const SUFFIX: &str = ".partial";

/// Where a copy lives until it is complete and verified.
pub(crate) fn partial_copy(operation: i64, destination: &Path) -> PathBuf {
    destination.with_file_name(format!("{PREFIX}{operation}{SUFFIX}"))
}

pub(crate) fn is_partial_copy(path: &Path) -> bool {
    path.file_name()
        .and_then(|name| name.to_str())
        .is_some_and(|name| name.starts_with(PREFIX) && name.ends_with(SUFFIX))
}

impl Engine {
    /// Moves an open, already checked file. On error, `source` is untouched and
    /// nothing new remains at the destination.
    ///
    /// `record` gets the identity the file will have at the destination, before
    /// anything appears there. Recovery relies on it.
    pub(crate) fn transfer(
        &self,
        operation: i64,
        file: OpenFile,
        source: &Path,
        destination: &Path,
        mut record: impl FnMut(Option<FileId>) -> Result<()>,
    ) -> Result<()> {
        if !self.options.always_copy {
            record(file.snapshot()?.id)?;
            match file.rename_to(destination) {
                Err(error) if error.kind() == io::ErrorKind::CrossesDevices => {}
                Err(error) => return Err(placing_failed(error, destination)),
                Ok(()) => return Ok(()),
            }
        }
        self.copy_across(operation, file, source, destination, record)
    }

    fn copy_across(
        &self,
        operation: i64,
        file: OpenFile,
        source: &Path,
        destination: &Path,
        mut record: impl FnMut(Option<FileId>) -> Result<()>,
    ) -> Result<()> {
        let checked = file.snapshot()?;
        drop(file);
        // From here to the end, no program can change the original.
        let original = OpenFile::open_locked(source)?;
        if original.snapshot()? != checked {
            return Err(Error::FileChanged);
        }
        let folder = destination.parent().ok_or(Error::FolderUnavailable)?;
        let available = free_space(folder)?;
        if available < checked.size {
            return Err(Error::NotEnoughSpace {
                needed: checked.size,
                available,
            });
        }

        let partial = partial_copy(operation, destination);
        if let Err(error) = copy_new(source, &partial) {
            // `AlreadyExists` can only mean a leftover that isn't from this attempt.
            if error.kind() != io::ErrorKind::AlreadyExists {
                remove_own_copy(OpenFile::open(&partial));
            }
            return Err(error.into());
        }
        self.reached(Step::Copied);

        let copy = OpenFile::open_locked(&partial)?;
        let placed = (|| {
            if hash(&original)? != hash(&copy)? {
                return Err(Error::CopyMismatch);
            }
            record(copy.snapshot()?.id)?;
            copy.rename_to(destination)
                .map_err(|error| placing_failed(error, destination))
        })();
        if let Err(error) = placed {
            remove_own_copy(Ok(copy));
            return Err(error);
        }
        self.reached(Step::Placed);

        // Not every system can keep other programs from writing in the meantime.
        if original.snapshot()? != checked {
            remove_own_copy(Ok(copy));
            return Err(Error::FileChanged);
        }

        if let Err(error) = original.delete_permanently() {
            // The original can't be removed, so this isn't a move. Take it back.
            remove_own_copy(Ok(copy));
            return Err(error.into());
        }
        Ok(())
    }
}

/// Removes a copy that Sorty made and nobody else has seen as finished.
fn remove_own_copy(copy: io::Result<OpenFile>) {
    // If this fails, a file named `.sorty-….partial` stays behind. The index
    // ignores it, and the original is safe.
    let _ = copy.and_then(OpenFile::delete_permanently);
}

fn placing_failed(error: io::Error, destination: &Path) -> Error {
    match error.kind() {
        io::ErrorKind::AlreadyExists => name_taken(destination),
        io::ErrorKind::NotFound => Error::FolderUnavailable,
        _ => error.into(),
    }
}

fn hash(file: &OpenFile) -> Result<blake3::Hash> {
    let mut hasher = blake3::Hasher::new();
    let mut buffer = vec![0; 1024 * 1024];
    let mut reader = file.reader();
    loop {
        match reader.read(&mut buffer)? {
            0 => return Ok(hasher.finalize()),
            read => hasher.update(&buffer[..read]),
        };
    }
}
