//! Files with identical contents. Names and dates don't matter, and nothing is
//! called a duplicate on the strength of its size or a sample.

use std::collections::HashMap;
use std::io::{Read, Seek, SeekFrom};
use std::sync::atomic::{AtomicBool, Ordering};

use rusqlite::{OptionalExtension, params};
use sorty_platform::OpenFile;

use crate::operations::read_file;
use crate::{BatchSummary, Engine, Error, FileState, IndexedFile, ItemResult, Result};

type Hash = [u8; 32];

/// Read from both ends first: most files of equal size differ there already.
const SAMPLE: u64 = 64 * 1024;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct DuplicateGroup {
    /// At least two, oldest first.
    pub files: Vec<IndexedFile>,
}

impl DuplicateGroup {
    /// Space taken by all copies but one.
    pub fn wasted(&self) -> u64 {
        self.files.first().map_or(0, |file| file.size) * (self.files.len() as u64 - 1)
    }
}

impl Engine {
    /// Compares every indexed file. `progress` gets how many of how many candidates
    /// are done. Online-only files are left out, since reading would download them.
    ///
    /// # Errors
    ///
    /// Fails if cancelled, or if the database does.
    pub fn duplicates(
        &self,
        cancel: &AtomicBool,
        mut progress: impl FnMut(u64, u64),
    ) -> Result<Vec<DuplicateGroup>> {
        let candidates = self.same_size()?;
        let total = candidates.iter().map(|group| group.len() as u64).sum();
        let mut done = 0;
        let mut groups = Vec::new();
        for same_size in candidates {
            let mut by_sample = HashMap::<Hash, Vec<IndexedFile>>::new();
            let mut identities = Vec::new();
            for file in same_size {
                if cancel.load(Ordering::Relaxed) {
                    return Err(Error::Cancelled);
                }
                done += 1;
                progress(done, total);
                // A file that can't be read now is simply not compared.
                let Ok((open, snapshot)) = self.open_checked(&file) else {
                    continue;
                };
                drop(open);
                // Two names for the same data on disk don't take up space twice.
                if snapshot.id.is_some() && identities.contains(&snapshot.id) {
                    continue;
                }
                identities.push(snapshot.id);
                if let Ok(sample) = hash_file(&file, true, cancel) {
                    by_sample.entry(sample).or_default().push(file);
                }
            }
            for similar in by_sample.into_values().filter(|files| files.len() > 1) {
                let mut identical = HashMap::<Hash, Vec<IndexedFile>>::new();
                for file in similar {
                    if let Some(hash) = self.known_hash(&file, cancel)? {
                        identical.entry(hash).or_default().push(file);
                    }
                }
                groups.extend(identical.into_values().filter(|files| files.len() > 1).map(
                    |mut files| {
                        files.sort_by_key(|file| (file.created, file.id));
                        DuplicateGroup { files }
                    },
                ));
            }
        }
        groups.sort_by_key(|group| std::cmp::Reverse((group.wasted(), group.files[0].id)));
        Ok(groups)
    }

    /// Moves duplicates to the Recycle Bin as one action. Each file is compared
    /// again first, and goes only if an identical one that isn't in the list is
    /// still there.
    ///
    /// # Errors
    ///
    /// [`Error::NotConfirmed`] as for every batch. A file without another copy gets
    /// [`Error::LastCopy`] as its own result.
    pub fn trash_duplicates(
        &self,
        file_ids: &[i64],
        confirmed: Option<BatchSummary>,
    ) -> Result<Vec<ItemResult>> {
        self.many(file_ids, confirmed, |id| {
            let file = self.file(id)?;
            let never = AtomicBool::new(false);
            let (open, _) = self.open_checked(&file)?;
            drop(open);
            let hash = hash_file(&file, false, &never)?;
            let has_other = self.others_like(id, &hash)?.into_iter().any(|other| {
                !file_ids.contains(&other.id)
                    && self.is_another_file(&file, &other)
                    && hash_file(&other, false, &never).is_ok_and(|theirs| theirs == hash)
            });
            if has_other {
                self.trash_one(id)
            } else {
                Err(Error::LastCopy)
            }
        })
    }

    /// Not the same data under a second name, which would vanish along with it.
    fn is_another_file(&self, file: &IndexedFile, other: &IndexedFile) -> bool {
        let id = |file| {
            self.open_checked(file)
                .ok()
                .map(|(_, snapshot)| snapshot.id)
        };
        match (id(file), id(other)) {
            (Some(a), Some(b)) => a.is_none() || a != b,
            _ => false,
        }
    }

    fn others_like(&self, file_id: i64, hash: &Hash) -> Result<Vec<IndexedFile>> {
        let database = self.database();
        let mut query = database.prepare_cached(
            "SELECT files.*, folders.path AS folder FROM hashes
             JOIN files ON files.id = file_id JOIN folders ON folders.id = folder_id
             WHERE hash = ?1 AND files.id <> ?2 AND state IN ('pending', 'kept', 'later')",
        )?;
        let rows = query.query_map(params![hash, file_id], read_file)?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    fn same_size(&self) -> Result<Vec<Vec<IndexedFile>>> {
        let database = self.database();
        let mut query = database.prepare_cached(
            "SELECT files.*, folders.path AS folder FROM files JOIN folders ON folders.id = folder_id
             WHERE available AND NOT cloud_only AND size > 0 AND state IN ('pending', 'kept', 'later')
                AND size IN (SELECT size FROM files
                    WHERE NOT cloud_only AND size > 0 AND state IN ('pending', 'kept', 'later')
                    GROUP BY size HAVING count(*) > 1)
             ORDER BY size DESC, files.id",
        )?;
        let mut groups: Vec<Vec<IndexedFile>> = Vec::new();
        for file in query.query_map([], read_file)? {
            let file = file?;
            match groups.last_mut() {
                Some(group) if group[0].size == file.size => group.push(file),
                _ => groups.push(vec![file]),
            }
        }
        Ok(groups)
    }

    /// The hash of the whole file, from the last time if it hasn't changed since.
    fn known_hash(&self, file: &IndexedFile, cancel: &AtomicBool) -> Result<Option<Hash>> {
        let known = self
            .database()
            .query_row(
                "SELECT hash FROM hashes WHERE file_id = ?1 AND size = ?2 AND modified_at = ?3",
                params![file.id, file.size as i64, file.modified as i64],
                |row| row.get::<_, Hash>(0),
            )
            .optional()?;
        if known.is_some() {
            return Ok(known);
        }
        let hash = match hash_file(file, false, cancel) {
            Err(Error::Cancelled) => return Err(Error::Cancelled),
            Err(_) => return Ok(None),
            Ok(hash) => hash,
        };
        self.database().execute(
            "INSERT OR REPLACE INTO hashes (file_id, size, modified_at, hash) VALUES (?1, ?2, ?3, ?4)",
            params![file.id, file.size as i64, file.modified as i64, hash],
        )?;
        Ok(Some(hash))
    }
}

fn hash_file(file: &IndexedFile, sample: bool, cancel: &AtomicBool) -> Result<Hash> {
    if file.cloud_only || matches!(file.state, FileState::Moved | FileState::Trashed) {
        return Err(Error::Online);
    }
    let open = OpenFile::open_to_read(&file.path)?;
    let mut hasher = blake3::Hasher::new();
    let mut buffer = vec![0; 1024 * 1024];
    let mut feed = |mut reader: &mut dyn Read| -> Result<()> {
        loop {
            if cancel.load(Ordering::Relaxed) {
                return Err(Error::Cancelled);
            }
            match reader.read(&mut buffer)? {
                0 => return Ok(()),
                read => hasher.update(&buffer[..read]),
            };
            reader = &mut *reader;
        }
    };
    let mut reader = open.reader();
    if sample && file.size > 2 * SAMPLE {
        feed(&mut Read::by_ref(&mut reader).take(SAMPLE))?;
        reader.seek(SeekFrom::End(-(SAMPLE as i64)))?;
    }
    feed(&mut reader)?;
    Ok(*hasher.finalize().as_bytes())
}
