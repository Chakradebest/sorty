//! The folders inside a folder, and how much room they take up on disk.

use std::collections::HashMap;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::thread;

use rusqlite::params;
use sorty_platform::times;

use crate::database::{read_path, sort_key};
use crate::index::is_left_out;
use crate::protected::contains;
use crate::{Engine, Error, Result};

/// Folders measured at the same time. More would only make a disk seek back and forth.
const AT_ONCE: usize = 4;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Subfolder {
    /// Relative to the folder the user added.
    pub path: PathBuf,
    /// In full, to show it.
    pub full_path: PathBuf,
    /// Files Sorty knows in it, including everything deeper.
    pub files: u64,
    /// Those of them that aren't decided yet.
    pub pending: u64,
    pub modified: u64,
}

/// What a folder holds, however deep, hidden files included.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct FolderSize {
    pub bytes: u64,
    pub files: u64,
    /// False if something in it couldn't be read, so there may be more.
    pub complete: bool,
}

#[derive(Clone, Copy, Default)]
struct Known {
    files: u64,
    pending: u64,
}

impl Engine {
    /// The folders directly inside `within`, by name. Only their listing is read.
    ///
    /// # Errors
    ///
    /// [`Error::FolderUnavailable`] if it isn't there or isn't part of the folder.
    pub fn subfolders(&self, folder_id: i64, within: &Path) -> Result<Vec<Subfolder>> {
        let mut known = self.known_below(folder_id, within)?;
        let mut found: Vec<Subfolder> = self
            .folders_inside(folder_id, within)?
            .into_iter()
            .map(|(full_path, modified)| {
                let path = within.join(full_path.file_name().unwrap_or_default());
                let Known { files, pending } = known.remove(&path).unwrap_or_default();
                Subfolder {
                    path,
                    full_path,
                    files,
                    pending,
                    modified,
                }
            })
            .collect();
        found.sort_by_cached_key(|folder| {
            sort_key(
                &folder
                    .path
                    .file_name()
                    .unwrap_or_default()
                    .to_string_lossy(),
            )
        });
        Ok(found)
    }

    /// Measures each folder directly inside `within`, and calls `found` as soon as one
    /// is done, with its path relative to the added folder.
    ///
    /// # Errors
    ///
    /// As for [`Engine::subfolders`], and [`Error::Cancelled`].
    pub fn measure_subfolders(
        &self,
        folder_id: i64,
        within: &Path,
        cancel: &AtomicBool,
        found: impl Fn(PathBuf, FolderSize) + Sync,
    ) -> Result<()> {
        let folders = self.folders_inside(folder_id, within)?;
        let next = AtomicUsize::new(0);
        thread::scope(|scope| {
            for _ in 0..AT_ONCE.min(folders.len()) {
                scope.spawn(|| {
                    while let Some((folder, _)) = folders.get(next.fetch_add(1, Ordering::Relaxed))
                    {
                        let Some(size) = measure(folder, cancel) else {
                            return;
                        };
                        found(within.join(folder.file_name().unwrap_or_default()), size);
                    }
                });
            }
        });
        if cancel.load(Ordering::Relaxed) {
            return Err(Error::Cancelled);
        }
        Ok(())
    }

    /// Full paths and dates. Leaves out what a scan does.
    fn folders_inside(&self, folder_id: i64, within: &Path) -> Result<Vec<(PathBuf, u64)>> {
        let root = self.folder(folder_id)?.path;
        // It comes from the interface, so it may not lead anywhere else.
        let is_plain = within
            .components()
            .all(|part| matches!(part, Component::Normal(_)));
        let directory = root.join(within);
        let real = fs::canonicalize(&directory).map_err(|_| Error::FolderUnavailable)?;
        if !is_plain || !contains(&root, &real) {
            return Err(Error::FolderUnavailable);
        }
        let include_hidden = self.settings()?.include_hidden;
        let entries = fs::read_dir(&directory).map_err(|_| Error::FolderUnavailable)?;
        Ok(entries
            .flatten()
            .filter_map(|entry| {
                let metadata = entry.metadata().ok()?;
                let path = entry.path();
                // Links and junctions aren't folders here.
                let is_shown = metadata.is_dir()
                    && !is_left_out(&entry.file_name(), &metadata, include_hidden)
                    && !self.options.protected.is_system(&path);
                is_shown.then(|| (path, times(&metadata).1))
            })
            .collect())
    }

    /// What the index has for each folder directly inside `within`.
    fn known_below(&self, folder_id: i64, within: &Path) -> Result<HashMap<PathBuf, Known>> {
        let database = self.database();
        let mut query = database.prepare_cached(
            "SELECT parent, count(*) AS files, sum(state = 'pending') AS pending FROM files
             WHERE folder_id = ?1 AND state IN ('pending', 'kept', 'later') AND parent <> x''
             GROUP BY parent",
        )?;
        let mut rows = query.query(params![folder_id])?;
        let mut found = HashMap::<PathBuf, Known>::new();
        while let Some(row) = rows.next()? {
            let parent = read_path(row, "parent")?;
            let child = parent
                .strip_prefix(within)
                .ok()
                .and_then(|rest| rest.components().next());
            if let Some(child) = child {
                let known = found.entry(within.join(child)).or_default();
                known.files += row.get::<_, u64>("files")?;
                known.pending += row.get::<_, u64>("pending")?;
            }
        }
        Ok(found)
    }
}

/// Adds up listings, so no file is opened and nothing is downloaded. `None` if
/// cancelled.
fn measure(folder: &Path, cancel: &AtomicBool) -> Option<FolderSize> {
    let mut size = FolderSize {
        complete: true,
        ..FolderSize::default()
    };
    let mut waiting = vec![folder.to_path_buf()];
    // Links aren't followed, so this ends and counts nothing twice.
    while let Some(directory) = waiting.pop() {
        let Ok(entries) = fs::read_dir(&directory) else {
            size.complete = false;
            continue;
        };
        for entry in entries {
            if cancel.load(Ordering::Relaxed) {
                return None;
            }
            let Ok((path, metadata)) =
                entry.and_then(|entry| Ok((entry.path(), entry.metadata()?)))
            else {
                size.complete = false;
                continue;
            };
            if metadata.is_dir() {
                waiting.push(path);
            } else if metadata.is_file() {
                size.files += 1;
                size.bytes += metadata.len();
            }
        }
    }
    Some(size)
}
