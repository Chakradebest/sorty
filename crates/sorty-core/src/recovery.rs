//! Working out what happened to operations that a crash interrupted.
//!
//! The journal says what was planned; the disk says how far it got. A file is
//! recognized by its identity, never by its name alone. When the two don't add
//! up, nothing is changed and the user is told.

use std::path::{Path, PathBuf};

use sorty_platform::{FileId, OpenFile, find_recycled};

use crate::operations::{Kind, Operation, finish, read_operation};
use crate::transfer::partial_copy;
use crate::{Engine, Error, OperationId, Result};

/// What was found at launch. All empty after a normal exit.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct RecoveryReport {
    /// Had finished on disk; the records now say so too.
    pub completed: Vec<OperationId>,
    /// Hadn't changed anything.
    pub reverted: Vec<OperationId>,
    /// Unclear. The user should look at these.
    pub unclear: Vec<OperationId>,
}

/// An interrupted operation, for showing to the user.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Interrupted {
    pub source: PathBuf,
    pub destination: Option<PathBuf>,
}

enum Found {
    AtSource,
    AtDestination,
    Unclear,
}

impl Engine {
    pub(crate) fn recover(&self) -> Result<RecoveryReport> {
        let mut report = RecoveryReport::default();
        for operation in self.unfinished()? {
            let undoing = operation.status == "undoing";
            let (completed, found) = match (self.locate(&operation)?, undoing) {
                (Found::AtDestination, false) => {
                    self.complete(operation.id)?;
                    (true, true)
                }
                (Found::AtSource, true) => {
                    let identity = identity(&operation.source).or(operation.source_id);
                    self.complete_undo(&operation, identity)?;
                    (true, true)
                }
                (Found::AtSource, false) => {
                    self.failed(operation.id, &Error::Cancelled)?;
                    (false, true)
                }
                (Found::AtDestination, true) => {
                    finish(&self.database(), operation.id, "done")?;
                    (false, true)
                }
                (Found::Unclear, _) => {
                    finish(&self.database(), operation.id, "needs_review")?;
                    (false, false)
                }
            };
            match (found, completed) {
                (false, _) => report.unclear.push(operation.id),
                (true, true) => report.completed.push(operation.id),
                (true, false) => report.reverted.push(operation.id),
            }
        }
        Ok(report)
    }

    /// # Errors
    ///
    /// Fails if there is no such operation.
    pub fn interrupted(&self, id: OperationId) -> Result<Interrupted> {
        let operation = self.operation(id)?;
        Ok(Interrupted {
            source: operation.source,
            destination: operation.dest,
        })
    }

    fn unfinished(&self) -> Result<Vec<Operation>> {
        let database = self.database();
        let mut query = database.prepare(
            "SELECT * FROM operations WHERE status IN ('executing', 'undoing') ORDER BY id",
        )?;
        let rows = query.query_map([], read_operation)?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    fn locate(&self, operation: &Operation) -> Result<Found> {
        let at_source = is_there(&operation.source, operation.source_id);
        if operation.kind == Kind::Trash {
            let item = match (&operation.dest, operation.dest_id) {
                (Some(path), id) if is_there(path, id) => return Ok(only_one(at_source, true)),
                _ => find_recycled(&operation.source, operation.source_id),
            };
            if let Some(item) = &item {
                self.record_dest(operation.id, Some(&item.path), item.id)?;
            }
            return Ok(only_one(at_source, item.is_some()));
        }
        let Some(dest) = &operation.dest else {
            return Ok(Found::Unclear);
        };
        let at_dest = is_there(dest, operation.dest_id);
        let (target, original_is_safe) = match operation.status.as_str() {
            "undoing" => (&operation.source, at_dest),
            _ => (dest, at_source),
        };
        // An unfinished copy is Sorty's own file, but it goes only while the
        // original is confirmed to be in place.
        if original_is_safe {
            let _ = OpenFile::open(&partial_copy(operation.id, target))
                .and_then(OpenFile::delete_permanently);
        }
        Ok(only_one(at_source, at_dest))
    }
}

fn only_one(at_source: bool, at_destination: bool) -> Found {
    match (at_source, at_destination) {
        (true, false) => Found::AtSource,
        (false, true) => Found::AtDestination,
        // Both: a verified copy exists, but the original wasn't removed yet. The
        // user decides which one to keep.
        _ => Found::Unclear,
    }
}

fn is_there(path: &Path, expected: Option<FileId>) -> bool {
    expected.is_some() && identity(path) == expected
}

fn identity(path: &Path) -> Option<FileId> {
    OpenFile::open(path).ok()?.snapshot().ok()?.id
}
