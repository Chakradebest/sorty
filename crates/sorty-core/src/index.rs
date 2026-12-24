//! Keeps the index in step with the disk. Scanning only reads directory
//! listings: no file is opened, so nothing is downloaded from OneDrive.

use std::collections::{HashMap, HashSet};
use std::fs::{self, Metadata};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};

use rusqlite::{Connection, params};
use sorty_platform::{FileId, OpenFile, is_cloud_only, times};

use crate::database::{blob, encode_id, now, parent_blob, read_id, read_path, sort_key};
use crate::names::extension;
use crate::transfer::is_partial_copy;
use crate::{Engine, Error, Folder, Result};

/// Small enough that the first files can be shown almost at once.
const FIRST_BATCH: usize = 500;
/// Every write waits for the disk, so the rest goes in fewer, larger ones.
const BATCH: usize = 5000;

/// True for what the file manager hides. Windows' own system files are never shown.
#[cfg(windows)]
pub(crate) fn is_left_out(
    _name: &std::ffi::OsStr,
    metadata: &Metadata,
    include_hidden: bool,
) -> bool {
    use std::os::windows::fs::MetadataExt;
    const HIDDEN: u32 = 0x2;
    const SYSTEM: u32 = 0x4;
    let left_out = if include_hidden {
        SYSTEM
    } else {
        HIDDEN | SYSTEM
    };
    metadata.file_attributes() & left_out != 0
}

/// True for names that start with a dot, which file managers hide.
#[cfg(not(windows))]
pub(crate) fn is_left_out(
    name: &std::ffi::OsStr,
    _metadata: &Metadata,
    include_hidden: bool,
) -> bool {
    let name = name.as_encoded_bytes();
    name == b".DS_Store" || (!include_hidden && name.starts_with(b"."))
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct ScanSummary {
    pub files: u64,
    /// Folders Windows wouldn't let Sorty read. What was known about them stays.
    pub unreadable: u64,
    /// Files that were there last time and aren't any more.
    pub missing: u64,
}

/// What a listing says about a file. If it's the same as last time, there's
/// nothing to write.
#[derive(PartialEq, Eq)]
struct Listed {
    size: u64,
    created: u64,
    modified: u64,
    cloud_only: bool,
}

impl From<&Metadata> for Listed {
    fn from(metadata: &Metadata) -> Self {
        let (created, modified) = times(metadata);
        Self {
            size: metadata.len(),
            created,
            modified,
            cloud_only: is_cloud_only(metadata),
        }
    }
}

struct Found {
    rel_path: PathBuf,
    metadata: Metadata,
}

impl Engine {
    /// Brings the index up to date. `progress` gets the number of files so far.
    ///
    /// # Errors
    ///
    /// [`Error::FolderUnavailable`] if the folder can't be reached, in which case
    /// everything known about it is kept.
    pub fn scan(
        &self,
        folder_id: i64,
        cancel: &AtomicBool,
        mut progress: impl FnMut(u64),
    ) -> Result<ScanSummary> {
        let folder = self.folder(folder_id)?;
        let available = folder.path.is_dir();
        self.database().execute(
            "UPDATE folders SET available = ?2 WHERE id = ?1",
            params![folder_id, available],
        )?;
        if !available {
            return Err(Error::FolderUnavailable);
        }

        let scan: i64 = self.database().query_row(
            "UPDATE folders SET scan = scan + 1 WHERE id = ?1 RETURNING scan",
            [folder_id],
            |row| row.get(0),
        )?;

        let mut summary = ScanSummary::default();
        let mut unreadable = Vec::new();
        let mut batch = Vec::with_capacity(BATCH);
        let mut known = known_files(&self.database(), folder_id)?;
        let mut unchanged = HashSet::new();
        let include_hidden = self.settings()?.include_hidden;
        // Folders still to visit. No recursion, so depth can't exhaust the stack.
        let mut waiting = vec![folder.path.clone()];
        while let Some(directory) = waiting.pop() {
            let Ok(entries) = fs::read_dir(&directory) else {
                // The folder itself went away: this says nothing about its files.
                if directory == folder.path {
                    return Err(Error::FolderUnavailable);
                }
                unreadable.push(directory);
                continue;
            };
            for entry in entries {
                if cancel.load(Ordering::Relaxed) {
                    return Err(Error::Cancelled);
                }
                // On Windows this comes with the listing; the file isn't opened.
                let Ok((path, metadata)) =
                    entry.and_then(|entry| Ok((entry.path(), entry.metadata()?)))
                else {
                    // The rest of this listing can't be trusted.
                    unreadable.push(directory.clone());
                    break;
                };
                if is_left_out(
                    path.file_name().unwrap_or_default(),
                    &metadata,
                    include_hidden,
                ) {
                    continue;
                }
                // Links and junctions are neither files nor folders here.
                if metadata.is_dir() {
                    if folder.include_subfolders && !self.options.protected.is_system(&path) {
                        waiting.push(path);
                    }
                } else if metadata.is_file() && !is_partial_copy(&path) {
                    let Ok(rel_path) = path.strip_prefix(&folder.path) else {
                        continue;
                    };
                    summary.files += 1;
                    match known.remove(rel_path) {
                        Some((id, listed)) if listed == Listed::from(&metadata) => {
                            unchanged.insert(id);
                        }
                        _ => batch.push(Found {
                            rel_path: rel_path.to_path_buf(),
                            metadata,
                        }),
                    }
                    let files = summary.files as usize;
                    if files == FIRST_BATCH || files.is_multiple_of(BATCH) {
                        self.store(folder_id, scan, &mut batch)?;
                        progress(summary.files);
                    }
                }
            }
        }
        self.store(folder_id, scan, &mut batch)?;
        summary.unreadable = unreadable.len() as u64;
        // A drive unplugged halfway looks like many missing files. It isn't.
        if !folder.path.is_dir() {
            return Err(Error::FolderUnavailable);
        }
        summary.missing = self.settle_missing(&folder, scan, &unchanged, &unreadable)?;
        self.database().execute(
            "UPDATE folders SET last_scan_at = ?2, unreadable = ?3 WHERE id = ?1",
            params![folder_id, now(), summary.unreadable],
        )?;
        progress(summary.files);
        Ok(summary)
    }

    fn store(&self, folder_id: i64, scan: i64, batch: &mut Vec<Found>) -> Result<()> {
        let mut database = self.database();
        let transaction = database.transaction()?;
        {
            // A path Sorty emptied may hold a new file now, which starts over as
            // pending. But if Sorty emptied it during this scan, the listing is
            // simply out of date.
            let mut insert = transaction.prepare_cached(
                "INSERT INTO files (folder_id, rel_path, parent, sort_name, name, ext, size, created_at, modified_at,
                                    cloud_only, state_at, first_scan, last_seen_scan)
                 VALUES (?1, ?2, ?11, ?12, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10)
                 ON CONFLICT (folder_id, rel_path) DO UPDATE SET
                    parent = excluded.parent,
                    sort_name = excluded.sort_name,
                    size = excluded.size,
                    created_at = excluded.created_at,
                    modified_at = excluded.modified_at,
                    cloud_only = excluded.cloud_only,
                    last_seen_scan = excluded.last_seen_scan,
                    identity = CASE WHEN state IN ('moved', 'trashed', 'missing')
                                    THEN NULL ELSE identity END,
                    state = CASE WHEN state IN ('moved', 'trashed', 'missing')
                                 THEN 'pending' ELSE state END
                 WHERE NOT (state IN ('moved', 'trashed') AND touched_scan >= excluded.last_seen_scan)",
            )?;
            for Found { rel_path, metadata } in batch.iter() {
                let (created, modified) = times(metadata);
                insert.execute(params![
                    folder_id,
                    blob(rel_path),
                    rel_path.file_name().unwrap_or_default().to_string_lossy(),
                    extension(rel_path),
                    metadata.len() as i64,
                    created as i64,
                    modified as i64,
                    is_cloud_only(metadata),
                    now(),
                    scan,
                    parent_blob(rel_path),
                    sort_key(&rel_path.file_name().unwrap_or_default().to_string_lossy()),
                ])?;
            }
        }
        transaction.commit()?;
        batch.clear();
        Ok(())
    }

    /// Handles files that weren't seen. One that Explorer renamed keeps its
    /// decision; the others become missing.
    fn settle_missing(
        &self,
        folder: &Folder,
        scan: i64,
        unchanged: &HashSet<i64>,
        unreadable: &[PathBuf],
    ) -> Result<u64> {
        let mut database = self.database();
        let mut gone = unseen(&database, folder.id, scan)?;
        gone.retain(|(id, rel_path, _)| {
            if unchanged.contains(id) {
                return false;
            }
            let path = folder.path.join(rel_path);
            !unreadable.iter().any(|unread| path.starts_with(unread))
        });
        if gone.is_empty() {
            return Ok(0);
        }

        let decided: HashMap<FileId, i64> = gone
            .iter()
            .filter_map(|(id, _, identity)| Some(((*identity)?, *id)))
            .collect();
        let new = if decided.is_empty() {
            Vec::new()
        } else {
            first_seen(&database, folder.id, scan)?
        };
        drop(database);
        let mut renamed = Vec::new();
        for (new_id, rel_path) in new {
            let identity = OpenFile::open(&folder.path.join(rel_path))
                .and_then(|file| file.snapshot())
                .ok()
                .and_then(|snapshot| snapshot.id);
            if let Some(old_id) = identity.and_then(|identity| decided.get(&identity)) {
                renamed.push((*old_id, new_id, identity));
            }
        }

        database = self.database();
        let transaction = database.transaction()?;
        for (old, new, identity) in &renamed {
            transaction.execute(
                "UPDATE files SET (state, state_at) = (SELECT state, state_at FROM files WHERE id = ?1),
                    identity = ?3
                 WHERE id = ?2",
                params![old, new, encode_id(*identity)],
            )?;
            transaction.execute(
                "UPDATE operations SET file_id = ?2 WHERE file_id = ?1",
                [old, new],
            )?;
            transaction.execute("DELETE FROM files WHERE id = ?1", [old])?;
        }
        let mut missing = 0;
        for (id, ..) in &gone {
            missing += transaction.execute(
                "UPDATE files SET state = 'missing', state_at = ?2 WHERE id = ?1 AND touched_scan < ?3",
                params![id, now(), scan],
            )? as u64;
        }
        transaction.commit()?;
        Ok(missing)
    }
}

/// Present files by relative path, as the last listing described them. Leaves out
/// rows from older versions that still miss a column the scan fills in.
fn known_files(database: &Connection, folder: i64) -> Result<HashMap<PathBuf, (i64, Listed)>> {
    let mut query = database.prepare(
        "SELECT id, rel_path, size, created_at, modified_at, cloud_only FROM files
         WHERE folder_id = ?1 AND state IN ('pending', 'kept', 'later') AND sort_name <> ''",
    )?;
    let rows = query.query_map([folder], |row| {
        let listed = Listed {
            size: row.get("size")?,
            created: row.get("created_at")?,
            modified: row.get("modified_at")?,
            cloud_only: row.get("cloud_only")?,
        };
        Ok((read_path(row, "rel_path")?, (row.get("id")?, listed)))
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

type Unseen = (i64, PathBuf, Option<FileId>);

fn unseen(database: &Connection, folder: i64, scan: i64) -> Result<Vec<Unseen>> {
    let mut query = database.prepare(
        "SELECT id, rel_path, identity FROM files
         WHERE folder_id = ?1 AND last_seen_scan < ?2 AND touched_scan < ?2
            AND state IN ('pending', 'kept', 'later')",
    )?;
    let rows = query.query_map(params![folder, scan], |row| {
        Ok((
            row.get(0)?,
            read_path(row, "rel_path")?,
            read_id(row, "identity")?,
        ))
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// Files this scan saw for the first time.
fn first_seen(database: &Connection, folder: i64, scan: i64) -> Result<Vec<(i64, PathBuf)>> {
    let mut query = database.prepare(
        "SELECT id, rel_path FROM files
         WHERE folder_id = ?1 AND first_scan = ?2 AND state = 'pending'",
    )?;
    let rows = query.query_map(params![folder, scan], |row| {
        Ok((row.get(0)?, read_path(row, "rel_path")?))
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}
