//! Storage. Every date Sorty records itself is in milliseconds since 1970;
//! dates of files stay in Windows' own unit, so they compare exactly.

use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::functions::FunctionFlags;
use rusqlite::{Connection, ErrorCode, Row};
use sorty_platform::{FileId, OpenFile, decode_path, encode_path};

use crate::Result;

/// Each entry upgrades the database by one version. Never edit one that has
/// shipped; add another.
const MIGRATIONS: &[&str] = &[
    "
    CREATE TABLE folders (
        id INTEGER PRIMARY KEY,
        path BLOB NOT NULL UNIQUE,
        include_subfolders INTEGER NOT NULL,
        added_at INTEGER NOT NULL,
        last_scan_at INTEGER,
        scan INTEGER NOT NULL DEFAULT 0,
        unreadable INTEGER NOT NULL DEFAULT 0,
        available INTEGER NOT NULL DEFAULT 1
    ) STRICT;

    CREATE TABLE files (
        id INTEGER PRIMARY KEY,
        folder_id INTEGER NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
        rel_path BLOB NOT NULL,
        name TEXT NOT NULL,
        ext TEXT NOT NULL,
        size INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        modified_at INTEGER NOT NULL,
        cloud_only INTEGER NOT NULL,
        identity BLOB,
        state TEXT NOT NULL DEFAULT 'pending',
        state_at INTEGER NOT NULL,
        first_scan INTEGER NOT NULL,
        last_seen_scan INTEGER NOT NULL,
        -- The folder's scan number when an operation last changed this row.
        -- A scan with the same number may hold an older listing.
        touched_scan INTEGER NOT NULL DEFAULT 0,
        UNIQUE (folder_id, rel_path)
    ) STRICT;
    CREATE INDEX files_by_state ON files (folder_id, state, modified_at);
    CREATE INDEX files_by_size ON files (size);

    CREATE TABLE operations (
        id INTEGER PRIMARY KEY,
        batch_id INTEGER NOT NULL,
        kind TEXT NOT NULL,
        status TEXT NOT NULL,
        file_id INTEGER REFERENCES files(id) ON DELETE SET NULL,
        previous_state TEXT NOT NULL,
        new_state TEXT NOT NULL,
        source_path BLOB NOT NULL,
        source_identity BLOB,
        dest_path BLOB,
        dest_identity BLOB,
        size INTEGER NOT NULL,
        error TEXT,
        created_at INTEGER NOT NULL,
        finished_at INTEGER
    ) STRICT;
    CREATE INDEX operations_unfinished ON operations (status)
        WHERE status IN ('executing', 'undoing');
",
    "
    CREATE TABLE destinations (
        id INTEGER PRIMARY KEY,
        path BLOB NOT NULL UNIQUE,
        last_used_at INTEGER NOT NULL
    ) STRICT;
",
    "
    -- The folder a file is in, relative to the reviewed one. Filled in for
    -- existing rows by the scan at every launch.
    ALTER TABLE files ADD COLUMN parent BLOB NOT NULL DEFAULT x'';
    -- See `sort_key`. Also filled in by the scan.
    ALTER TABLE files ADD COLUMN sort_name TEXT NOT NULL DEFAULT '';
    CREATE INDEX files_by_parent ON files (folder_id, parent);

    CREATE TABLE hashes (
        file_id INTEGER PRIMARY KEY REFERENCES files(id) ON DELETE CASCADE,
        size INTEGER NOT NULL,
        modified_at INTEGER NOT NULL,
        hash BLOB NOT NULL
    ) STRICT;

    CREATE TABLE rules (
        id INTEGER PRIMARY KEY,
        position INTEGER NOT NULL,
        name TEXT NOT NULL,
        enabled INTEGER NOT NULL,
        folder_id INTEGER REFERENCES folders(id) ON DELETE CASCADE,
        extensions TEXT NOT NULL,
        name_contains TEXT NOT NULL,
        min_size INTEGER NOT NULL,
        min_age_days INTEGER NOT NULL,
        destination_id INTEGER NOT NULL REFERENCES destinations(id)
    ) STRICT;

    CREATE TABLE settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
    ) STRICT;
",
];

/// Opens the database, creating it if needed. A damaged one is set aside, not
/// deleted: the user's files don't depend on it.
pub(crate) fn open(path: &Path) -> Result<Connection> {
    match try_open(path) {
        Err(error) if is_damaged(&error) => {
            set_aside(path)?;
            Ok(try_open(path)?)
        }
        result => Ok(result?),
    }
}

fn try_open(path: &Path) -> rusqlite::Result<Connection> {
    let mut connection = Connection::open(path)?;
    // FULL makes a committed journal entry survive a power cut.
    connection.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA synchronous = FULL;
         PRAGMA foreign_keys = ON;
         PRAGMA busy_timeout = 5000;",
    )?;
    connection.create_scalar_function(
        "has_text",
        2,
        FunctionFlags::SQLITE_UTF8 | FunctionFlags::SQLITE_DETERMINISTIC,
        |context| {
            let name = context.get_raw(0).as_str()?.to_lowercase();
            // The text to look for is already in lower case.
            Ok(name.contains(context.get_raw(1).as_str()?))
        },
    )?;
    crate::grouping::register(&connection)?;
    let version: usize = connection.query_row("PRAGMA user_version", [], |row| row.get(0))?;
    for (index, migration) in MIGRATIONS.iter().enumerate().skip(version) {
        let transaction = connection.transaction()?;
        transaction.execute_batch(migration)?;
        transaction.pragma_update(None, "user_version", index + 1)?;
        transaction.commit()?;
    }
    Ok(connection)
}

/// Text that sorts as people expect: ignoring case, and "photo 9" before
/// "photo 10". Each number is written as its length and then its digits.
pub(crate) fn sort_key(name: &str) -> String {
    let mut key = String::with_capacity(name.len() + 8);
    let mut rest = name.chars().peekable();
    while let Some(next) = rest.next() {
        if !next.is_ascii_digit() {
            key.extend(next.to_lowercase());
            continue;
        }
        let mut digits = String::from(next);
        while let Some(digit) = rest.next_if(char::is_ascii_digit) {
            digits.push(digit);
        }
        let digits = digits.trim_start_matches('0');
        key.push_str(&format!("{:03}{digits}", digits.len()));
    }
    key
}

/// The folder part of a relative path; empty for files directly in the folder.
pub(crate) fn parent_blob(rel_path: &Path) -> Vec<u8> {
    blob(rel_path.parent().unwrap_or(Path::new("")))
}

fn is_damaged(error: &rusqlite::Error) -> bool {
    matches!(
        error.sqlite_error_code(),
        Some(ErrorCode::DatabaseCorrupt | ErrorCode::NotADatabase)
    )
}

fn set_aside(path: &Path) -> Result<()> {
    let name = path.file_name().unwrap_or_default().to_string_lossy();
    for suffix in ["", "-wal", "-shm"] {
        let part = path.with_file_name(format!("{name}{suffix}"));
        if part.exists() {
            let kept = path.with_file_name(format!("{name}.damaged-{}{suffix}", now()));
            OpenFile::open(&part)?.rename_to(&kept)?;
        }
    }
    Ok(())
}

pub(crate) fn now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |elapsed| elapsed.as_millis() as i64)
}

pub(crate) fn encode_id(id: Option<FileId>) -> Option<Vec<u8>> {
    id.map(|id| [&id.volume.to_le_bytes()[..], &id.file].concat())
}

pub(crate) fn read_id(row: &Row<'_>, column: &str) -> rusqlite::Result<Option<FileId>> {
    let bytes: Option<Vec<u8>> = row.get(column)?;
    Ok(bytes.and_then(|bytes| {
        let (volume, file) = bytes.split_first_chunk::<8>()?;
        Some(FileId {
            volume: u64::from_le_bytes(*volume),
            file: file.try_into().ok()?,
        })
    }))
}

pub(crate) fn read_path(row: &Row<'_>, column: &str) -> rusqlite::Result<PathBuf> {
    Ok(decode_path(row.get_ref(column)?.as_blob()?))
}

pub(crate) fn blob(path: &Path) -> Vec<u8> {
    encode_path(path)
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn sets_a_damaged_database_aside() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("sorty.db");
        std::fs::write(
            &path,
            "this is not a database, but it is long enough to look".repeat(40),
        )
        .unwrap();
        let connection = open(&path).unwrap();
        connection.execute_batch("SELECT * FROM files").unwrap();
        let kept = std::fs::read_dir(dir.path())
            .unwrap()
            .filter(|entry| {
                entry
                    .as_ref()
                    .unwrap()
                    .file_name()
                    .to_string_lossy()
                    .contains("damaged")
            })
            .count();
        assert_eq!(kept, 1);
    }

    #[test]
    fn sorts_numbers_by_value() {
        let mut names = ["img 10", "IMG 9", "img 010b", "a", "img", "é"];
        names.sort_by_key(|name| sort_key(name));
        assert_eq!(names, ["a", "img", "IMG 9", "img 10", "img 010b", "é"]);
    }

    #[test]
    fn reopening_keeps_data() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("sorty.db");
        open(&path)
            .unwrap()
            .execute(
                "INSERT INTO folders (path, include_subfolders, added_at) VALUES (x'41', 1, 1)",
                [],
            )
            .unwrap();
        let count: i64 = open(&path)
            .unwrap()
            .query_row("SELECT count(*) FROM folders", [], |row| row.get(0))
            .unwrap();
        assert_eq!(count, 1);
    }
}
