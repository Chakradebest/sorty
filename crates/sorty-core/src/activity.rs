use std::path::PathBuf;

use rusqlite::params;

use crate::database::read_path;
use crate::{Engine, OperationId, Result};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ActivityKind {
    Move,
    Rename,
    Trash,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ActivityStatus {
    Done,
    Undone,
    Failed,
    /// Interrupted by a crash, with an unclear result.
    Unclear,
}

/// Something Sorty did to a file.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Activity {
    pub id: OperationId,
    pub kind: ActivityKind,
    pub status: ActivityStatus,
    pub source: PathBuf,
    /// The new path. `None` for the Recycle Bin, whose paths mean nothing to people.
    pub destination: Option<PathBuf>,
    pub size: u64,
    /// Milliseconds since 1970.
    pub at: i64,
}

impl Engine {
    /// File operations, newest first, older than `before` if given. Keep and Later
    /// aren't listed: they don't change any file.
    ///
    /// # Errors
    ///
    /// Fails if the database does.
    pub fn activity(&self, before: Option<OperationId>, limit: u32) -> Result<Vec<Activity>> {
        let database = self.database();
        let mut query = database.prepare_cached(
            "SELECT * FROM operations
             WHERE kind <> 'decide' AND (?1 IS NULL OR id < ?1) ORDER BY id DESC LIMIT ?2",
        )?;
        let rows = query.query_map(params![before, limit], |row| {
            let kind = match row.get_ref("kind")?.as_str()? {
                "move" => ActivityKind::Move,
                "rename" => ActivityKind::Rename,
                _ => ActivityKind::Trash,
            };
            let has_destination = kind != ActivityKind::Trash;
            Ok(Activity {
                id: row.get("id")?,
                kind,
                status: match row.get_ref("status")?.as_str()? {
                    "done" => ActivityStatus::Done,
                    "undone" => ActivityStatus::Undone,
                    "failed" => ActivityStatus::Failed,
                    _ => ActivityStatus::Unclear,
                },
                source: read_path(row, "source_path")?,
                destination: has_destination
                    .then(|| read_path(row, "dest_path"))
                    .transpose()?,
                size: row.get("size")?,
                at: row.get("created_at")?,
            })
        })?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }
}
