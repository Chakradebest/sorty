use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::{OptionalExtension, params};

use crate::database::{blob, now, read_path};
use crate::{BatchSummary, Engine, Error, ItemResult, OperationId, Result};

/// A folder that files are moved to.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Destination {
    pub id: i64,
    pub path: PathBuf,
}

impl Engine {
    /// Remembers a folder the user picked to move files to.
    ///
    /// # Errors
    ///
    /// [`Error::FolderUnavailable`] if files can't go there.
    pub fn add_destination(&self, path: &Path) -> Result<Destination> {
        let path = fs::canonicalize(path).map_err(|_| Error::FolderUnavailable)?;
        if !path.is_dir() || self.options.protected.is_system(&path) {
            return Err(Error::FolderUnavailable);
        }
        let id = self.database().query_row(
            "INSERT INTO destinations (path, last_used_at) VALUES (?1, ?2)
             ON CONFLICT (path) DO UPDATE SET last_used_at = excluded.last_used_at
             RETURNING id",
            params![blob(&path), now()],
            |row| row.get(0),
        )?;
        Ok(Destination { id, path })
    }

    /// The folders used last, newest first. Leaves out any that are gone.
    ///
    /// # Errors
    ///
    /// Fails if the database does.
    pub fn destinations(&self, limit: usize) -> Result<Vec<Destination>> {
        let all: Vec<Destination> = {
            let database = self.database();
            let mut query = database.prepare_cached(
                "SELECT id, path FROM destinations ORDER BY last_used_at DESC, id DESC LIMIT 50",
            )?;
            let rows = query.query_map([], |row| {
                Ok(Destination {
                    id: row.get("id")?,
                    path: read_path(row, "path")?,
                })
            })?;
            rows.collect::<rusqlite::Result<_>>()?
        };
        Ok(all
            .into_iter()
            .filter(|folder| folder.path.is_dir())
            .take(limit)
            .collect())
    }

    /// Moves a file to a remembered folder.
    ///
    /// # Errors
    ///
    /// As [`Engine::move_to`].
    pub fn move_to_destination(
        &self,
        file_id: i64,
        destination: i64,
        name: Option<&str>,
    ) -> Result<OperationId> {
        let path = self.use_destination(destination)?;
        self.move_to(file_id, &path, name)
    }

    /// Moves several files to a remembered folder, as one action to undo.
    ///
    /// # Errors
    ///
    /// As [`Engine::move_many`].
    pub fn move_many_to_destination(
        &self,
        file_ids: &[i64],
        destination: i64,
        confirmed: Option<BatchSummary>,
    ) -> Result<Vec<ItemResult>> {
        let path = self.use_destination(destination)?;
        self.move_many(file_ids, &path, confirmed)
    }

    /// Looks up a folder and puts it at the top of the recent ones.
    fn use_destination(&self, id: i64) -> Result<PathBuf> {
        self.database()
            .query_row(
                "UPDATE destinations SET last_used_at = ?2 WHERE id = ?1 RETURNING path",
                params![id, now()],
                |row| read_path(row, "path"),
            )
            .optional()?
            .ok_or(Error::Unknown("destination"))
    }
}
