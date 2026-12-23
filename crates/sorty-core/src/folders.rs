use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::{OptionalExtension, Row, params};

use crate::database::{blob, now, read_path};
use crate::protected::contains;
use crate::{Engine, Error, FolderRefusal, Result};

/// A folder the user added.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Folder {
    pub id: i64,
    pub path: PathBuf,
    pub include_subfolders: bool,
    /// False while its drive is disconnected.
    pub available: bool,
    pub last_scan_at: Option<i64>,
    /// Subfolders Windows wouldn't let Sorty read during the last scan.
    pub unreadable: u64,
    pub counts: FolderCounts,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct FolderCounts {
    pub pending: u64,
    pub kept: u64,
    pub later: u64,
    /// Total size of the files above.
    pub bytes: u64,
}

const SELECT: &str = "
    SELECT folders.*,
        coalesce(sum(state = 'pending'), 0) AS pending,
        coalesce(sum(state = 'kept'), 0) AS kept,
        coalesce(sum(state = 'later'), 0) AS later,
        coalesce(sum(size) FILTER (WHERE state IN ('pending', 'kept', 'later')), 0) AS bytes
    FROM folders LEFT JOIN files ON files.folder_id = folders.id";

impl Engine {
    /// Adds a folder. `confirmed` means the user agreed to add their whole home
    /// folder.
    ///
    /// # Errors
    ///
    /// [`Error::FolderRefused`] says why a folder can't be added.
    pub fn add_folder(
        &self,
        path: &Path,
        include_subfolders: bool,
        confirmed: bool,
    ) -> Result<Folder> {
        // Resolves links and `..`, so the checks see the real location.
        let path = fs::canonicalize(path).map_err(|_| Error::FolderUnavailable)?;
        if !path.is_dir() {
            return Err(Error::FolderRefused(FolderRefusal::NotAFolder));
        }
        self.options
            .protected
            .check(&path, confirmed)
            .map_err(Error::FolderRefused)?;
        for existing in self.folders()? {
            let same = contains(&existing.path, &path) && contains(&path, &existing.path);
            let refusal =
                if same || (existing.include_subfolders && contains(&existing.path, &path)) {
                    FolderRefusal::CoveredBy(existing.id)
                } else if include_subfolders && contains(&path, &existing.path) {
                    FolderRefusal::Contains(existing.id)
                } else {
                    continue;
                };
            return Err(Error::FolderRefused(refusal));
        }
        let id = {
            let database = self.database();
            database.execute(
                "INSERT INTO folders (path, include_subfolders, added_at) VALUES (?1, ?2, ?3)",
                params![blob(&path), include_subfolders, now()],
            )?;
            database.last_insert_rowid()
        };
        self.folder(id)
    }

    /// Forgets a folder and Sorty's decisions about it. The files aren't touched.
    ///
    /// # Errors
    ///
    /// Fails if there is no such folder.
    pub fn remove_folder(&self, id: i64) -> Result<()> {
        // An operation that is under way still needs its file's row.
        let _operations = self.history();
        match self
            .database()
            .execute("DELETE FROM folders WHERE id = ?1", [id])?
        {
            0 => Err(Error::Unknown("folder")),
            _ => Ok(()),
        }
    }

    /// # Errors
    ///
    /// Fails if the database does.
    pub fn folders(&self) -> Result<Vec<Folder>> {
        let database = self.database();
        let mut query = database.prepare(&format!(
            "{SELECT} GROUP BY folders.id ORDER BY added_at, folders.id"
        ))?;
        let folders = query
            .query_map([], read_folder)?
            .collect::<rusqlite::Result<_>>()?;
        Ok(folders)
    }

    /// # Errors
    ///
    /// Fails if there is no such folder.
    pub fn folder(&self, id: i64) -> Result<Folder> {
        self.database()
            .query_row(
                &format!("{SELECT} WHERE folders.id = ?1 GROUP BY folders.id"),
                [id],
                read_folder,
            )
            .optional()?
            .ok_or(Error::Unknown("folder"))
    }
}

fn read_folder(row: &Row<'_>) -> rusqlite::Result<Folder> {
    Ok(Folder {
        id: row.get("id")?,
        path: read_path(row, "path")?,
        include_subfolders: row.get("include_subfolders")?,
        available: row.get("available")?,
        last_scan_at: row.get("last_scan_at")?,
        unreadable: row.get("unreadable")?,
        counts: FolderCounts {
            pending: row.get("pending")?,
            kept: row.get("kept")?,
            later: row.get("later")?,
            bytes: row.get("bytes")?,
        },
    })
}
