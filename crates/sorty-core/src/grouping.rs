//! Puts files into groups, such as one for each month or kind.

use rusqlite::Connection;
use rusqlite::functions::{Context, FunctionFlags};
use rusqlite::types::ValueRef;
use sorty_platform::decode_path;

use crate::browse::PRESENT;
use crate::database::{read_path, sort_key};
use crate::{Engine, FileFilter, PageRequest, Result, Sort};

/// What files in a list are put together by.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Group {
    #[default]
    None,
    /// Pictures, videos, documents and so on. Keys are places in [`KINDS`].
    Kind,
    /// Keys are extensions.
    Type,
    /// Keys count how many of [`PageRequest::days`] a file is older than.
    Date,
    /// Keys count how many of [`SIZES`] a file is smaller than.
    Size,
    /// Keys are first letters, `0` for digits and `#` for anything else.
    Name,
    /// See [`FileGroup::folder`].
    Folder,
    /// Keys are 0 for undecided files, 1 for later and 2 for kept.
    Status,
}

/// Largest first.
pub const SIZES: [u64; 4] = [1 << 30, 100 << 20, 10 << 20, 1 << 20];

/// Extensions of each kind. Everything else is of the kind after the last.
pub const KINDS: [&[&str]; 7] = [
    &[
        "jpg", "jpeg", "jfif", "png", "gif", "webp", "bmp", "svg", "ico", "avif", "heic", "heif",
        "tif", "tiff", "raw", "dng", "cr2", "cr3", "nef", "arw", "orf", "rw2", "psd", "ai", "xcf",
        "kra", "fig", "blend",
    ],
    &[
        "mp4", "m4v", "mov", "webm", "mkv", "avi", "wmv", "mpg", "mpeg", "flv", "3gp", "ts", "ogv",
    ],
    &[
        "mp3", "m4a", "aac", "wav", "flac", "ogg", "oga", "opus", "wma", "aiff", "mid", "midi",
    ],
    &[
        "pdf", "doc", "docx", "docm", "odt", "rtf", "txt", "md", "markdown", "pages", "xls",
        "xlsx", "xlsm", "ods", "csv", "tsv", "numbers", "ppt", "pptx", "odp", "key", "epub",
        "mobi", "log",
    ],
    &[
        "zip", "rar", "7z", "tar", "gz", "tgz", "bz2", "xz", "zst", "iso", "cab", "img",
    ],
    &[
        "exe", "msi", "msix", "appx", "bat", "cmd", "ps1", "lnk", "url", "dmg", "pkg", "app",
        "deb", "rpm", "appimage", "apk", "jar",
    ],
    &[
        "json", "jsonc", "jsonl", "xml", "yaml", "yml", "toml", "ini", "cfg", "conf", "html",
        "htm", "css", "scss", "js", "mjs", "cjs", "jsx", "tsx", "py", "ipynb", "rs", "go", "java",
        "kt", "c", "h", "cpp", "hpp", "cs", "php", "rb", "sh", "sql", "lua", "swift", "r",
    ],
];

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct FileGroup {
    /// Its meaning depends on the [`Group`].
    pub key: String,
    /// The folder these files are in, relative to the one the user added, whose own
    /// path comes first. Only for [`Group::Folder`].
    pub folder: Option<(std::path::PathBuf, std::path::PathBuf)>,
    pub files: u64,
    pub bytes: u64,
}

fn kind_of(extension: &str) -> i64 {
    let known = KINDS.iter().position(|kind| kind.contains(&extension));
    known.unwrap_or(KINDS.len()) as i64
}

fn initial(name: &str) -> String {
    match name.chars().next() {
        Some(first) if first.is_ascii_digit() => "0".into(),
        Some(first) if first.is_alphabetic() => first.to_uppercase().collect(),
        _ => "#".into(),
    }
}

/// Text by which folders sort as people expect, each one before those inside it.
fn folder_key(context: &Context<'_>) -> rusqlite::Result<String> {
    let mut key = String::new();
    for index in 0..2 {
        let path = decode_path(context.get_raw(index).as_blob()?);
        for part in path.components() {
            key.push_str(&sort_key(&part.as_os_str().to_string_lossy()));
            key.push('\u{1}');
        }
    }
    Ok(key)
}

/// Makes the functions that `columns` uses known to the database.
pub(crate) fn register(connection: &Connection) -> rusqlite::Result<()> {
    let flags = FunctionFlags::SQLITE_UTF8 | FunctionFlags::SQLITE_DETERMINISTIC;
    connection.create_scalar_function("kind_of", 1, flags, |context| {
        Ok(kind_of(context.get_raw(0).as_str()?))
    })?;
    connection.create_scalar_function("initial", 1, flags, |context| {
        Ok(initial(context.get_raw(0).as_str()?))
    })?;
    connection.create_scalar_function("folder_key", 2, flags, |context| folder_key(context))
}

/// One more for every limit that the column is below.
fn below(column: &str, limits: &[u64]) -> String {
    let counts: Vec<String> = limits
        .iter()
        .map(|limit| format!("({column} < {})", (*limit).min(i64::MAX as u64)))
        .collect();
    if counts.is_empty() {
        // A number on its own would mean a column.
        "0 + 0".into()
    } else {
        counts.join(" + ")
    }
}

impl PageRequest {
    /// What tells the groups apart, and the direction they go in. Empty without groups.
    pub(crate) fn group_columns(&self) -> (Vec<String>, &'static str) {
        let forward = match (self.group, self.sort) {
            // A list from old to new has its oldest group first.
            (Group::Date, Sort::Modified | Sort::Created) | (Group::Size, Sort::Size) => {
                self.descending
            }
            (Group::Name, Sort::Name) | (Group::Type, Sort::Type) => !self.descending,
            _ => true,
        };
        let columns = match self.group {
            Group::None => vec![],
            Group::Kind => vec!["kind_of(files.ext)".into()],
            Group::Type => vec!["files.ext".into()],
            Group::Date if self.sort == Sort::Created => {
                vec![below("files.created_at", &self.days)]
            }
            Group::Date => vec![below("files.modified_at", &self.days)],
            Group::Size => vec![below("files.size", &SIZES)],
            Group::Name => vec!["initial(files.name)".into()],
            Group::Folder => vec![
                "folder_key(folders.path, files.parent)".into(),
                "files.folder_id".into(),
                "files.parent".into(),
            ],
            Group::Status => {
                vec!["CASE files.state WHEN 'pending' THEN 0 WHEN 'later' THEN 1 ELSE 2 END".into()]
            }
        };
        (columns, if forward { "ASC" } else { "DESC" })
    }
}

/// For `ORDER BY`, with a comma after each.
pub(crate) fn in_order(columns: &[String], direction: &str) -> String {
    columns
        .iter()
        .map(|column| format!("{column} {direction}, "))
        .collect()
}

impl Engine {
    /// The groups of a whole list, in the order in which [`Engine::page`] has their
    /// files. Empty without grouping.
    ///
    /// # Errors
    ///
    /// Fails if the database does.
    pub fn groups(&self, request: &PageRequest) -> Result<Vec<FileGroup>> {
        let (columns, direction) = request.group_columns();
        let Some(key) = columns.first() else {
            return Ok(Vec::new());
        };
        let filter = request.filter.bind(&PRESENT);
        let database = self.database();
        let order = in_order(&columns, direction);
        let mut query = database.prepare_cached(&format!(
            "SELECT {key} AS group_key, count(*) AS files, coalesce(sum(files.size), 0) AS bytes,
                folders.path AS folder, files.parent AS parent
             {} AND {} GROUP BY {} ORDER BY {}",
            FileFilter::FROM,
            FileFilter::IN_STATES,
            columns.join(", "),
            order.trim_end_matches(", "),
        ))?;
        let by_folder = request.group == Group::Folder;
        let groups = query.query_map(filter.parameters().as_slice(), |row| {
            let key = match row.get_ref("group_key")? {
                ValueRef::Integer(number) => number.to_string(),
                _ if by_folder => String::new(),
                other => other.as_str()?.to_owned(),
            };
            let folder = by_folder
                .then(|| {
                    Ok::<_, rusqlite::Error>((read_path(row, "folder")?, read_path(row, "parent")?))
                })
                .transpose()?;
            Ok(FileGroup {
                key,
                folder,
                files: row.get("files")?,
                bytes: row.get("bytes")?,
            })
        })?;
        Ok(groups.collect::<rusqlite::Result<_>>()?)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn no_extension_is_of_two_kinds() {
        let mut all: Vec<&str> = KINDS.concat();
        let count = all.len();
        all.sort_unstable();
        all.dedup();
        assert_eq!(all.len(), count);
    }

    #[test]
    fn names_begin_with_a_letter_a_digit_or_something_else() {
        let found = ["übung", "3 bears", "_draft", ""].map(initial);
        assert_eq!(found, ["Ü", "0", "#", "#"]);
    }
}
