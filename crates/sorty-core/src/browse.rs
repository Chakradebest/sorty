//! Lists of files: browsing, searching, sorting and filtering.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use rusqlite::{ToSql, named_params, params};

use crate::database::{blob, read_path};
use crate::operations::read_file;
use crate::{Engine, FileState, IndexedFile, Result};

/// Which files. The default is all of them.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct FileFilter {
    pub folder_id: Option<i64>,
    /// Relative to the folder. Empty for files directly in it.
    pub within: Option<PathBuf>,
    /// Also everything deeper than `within`.
    pub recursive: bool,
    /// Part of the name, in any case.
    pub text: String,
    /// In lower case and without the dot. Empty for every type.
    pub extensions: Vec<String>,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Sort {
    #[default]
    Modified,
    Created,
    Size,
    Name,
    Type,
}

#[derive(Clone, Debug, Default)]
pub struct PageRequest {
    pub filter: FileFilter,
    pub sort: Sort,
    pub descending: bool,
    pub offset: u32,
    pub limit: u32,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Page {
    pub files: Vec<IndexedFile>,
    pub total: u64,
    pub bytes: u64,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SubfolderCount {
    pub path: PathBuf,
    /// Including everything deeper.
    pub files: u64,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ExtensionCount {
    pub extension: String,
    pub files: u64,
}

/// A filter's values, ready to be bound.
pub(crate) struct Bound {
    folder_id: Option<i64>,
    within: Option<Vec<u8>>,
    deeper: Option<Vec<u8>>,
    text: String,
    extensions: String,
    states: String,
}

pub(crate) fn json_list(ids: &[i64]) -> String {
    let ids: Vec<String> = ids.iter().map(i64::to_string).collect();
    format!("[{}]", ids.join(","))
}

fn json_strings<'a>(texts: impl Iterator<Item = &'a str>) -> String {
    let quoted: Vec<String> = texts
        .map(|text| format!("\"{}\"", text.replace('\\', r"\\").replace('"', "\\\"")))
        .collect();
    format!("[{}]", quoted.join(","))
}

impl FileFilter {
    pub(crate) const FROM: &str = "FROM files JOIN folders ON folders.id = folder_id
        WHERE available AND (:folder IS NULL OR folder_id = :folder)
            AND (:within IS NULL OR parent = :within
                OR (:deeper IS NOT NULL AND substr(parent, 1, length(:deeper)) = :deeper))
            AND (:text = '' OR has_text(name, :text))
            AND (:extensions = '[]' OR ext IN (SELECT value FROM json_each(:extensions)))";

    pub(crate) const IN_STATES: &str = "state IN (SELECT value FROM json_each(:states))";

    pub(crate) fn bind(&self, states: &[FileState]) -> Bound {
        let everywhere = self.recursive
            && self
                .within
                .as_deref()
                .is_none_or(|path| path == Path::new(""));
        let within = self.within.as_deref().filter(|_| !everywhere);
        Bound {
            folder_id: self.folder_id,
            within: within.map(blob),
            deeper: within.filter(|_| self.recursive).map(|path| {
                let mut prefix = blob(path);
                prefix.extend(blob(Path::new(std::path::MAIN_SEPARATOR_STR)));
                prefix
            }),
            text: self.text.trim().to_lowercase(),
            extensions: json_strings(self.extensions.iter().map(String::as_str)),
            states: json_strings(states.iter().map(|state| state.name())),
        }
    }
}

impl Bound {
    pub(crate) fn parameters(&self) -> Vec<(&str, &dyn ToSql)> {
        vec![
            (":folder", &self.folder_id),
            (":within", &self.within),
            (":deeper", &self.deeper),
            (":text", &self.text),
            (":extensions", &self.extensions),
            (":states", &self.states),
        ]
    }
}

/// Files that are where Sorty last saw them.
const PRESENT: [FileState; 3] = [FileState::Pending, FileState::Kept, FileState::Later];

impl Engine {
    /// One part of a sorted, filtered list.
    ///
    /// # Errors
    ///
    /// Fails if the database does.
    pub fn page(&self, request: &PageRequest) -> Result<Page> {
        let column = match request.sort {
            Sort::Modified => "modified_at",
            Sort::Created => "created_at",
            Sort::Size => "size",
            Sort::Name => "sort_name",
            Sort::Type => "ext",
        };
        let direction = if request.descending { "DESC" } else { "ASC" };
        let filter = request.filter.bind(&PRESENT);
        let mut parameters = filter.parameters();
        let database = self.database();
        let (total, bytes) = database
            .prepare_cached(&format!(
                "SELECT count(*), coalesce(sum(size), 0) {} AND {}",
                FileFilter::FROM,
                FileFilter::IN_STATES
            ))?
            .query_row(parameters.as_slice(), |row| Ok((row.get(0)?, row.get(1)?)))?;
        parameters.extend_from_slice(named_params! {
            ":limit": request.limit,
            ":offset": request.offset,
        });
        // Sorting ids and fetching the few rows afterwards is many times faster
        // than sorting whole rows, far down a long list.
        let order = format!("files.{column} {direction}, files.sort_name, files.id");
        let mut query = database.prepare_cached(&format!(
            "SELECT files.*, folders.path AS folder
             FROM (SELECT files.id AS chosen {} AND {} ORDER BY {order} LIMIT :limit OFFSET :offset)
             JOIN files ON files.id = chosen JOIN folders ON folders.id = folder_id
             ORDER BY {order}",
            FileFilter::FROM,
            FileFilter::IN_STATES
        ))?;
        let rows = query.query_map(parameters.as_slice(), read_file)?;
        Ok(Page {
            files: rows.collect::<rusqlite::Result<_>>()?,
            total,
            bytes,
        })
    }

    /// The ids of everything a filter matches, for selecting all.
    ///
    /// # Errors
    ///
    /// Fails if the database does.
    pub fn all_ids(&self, filter: &FileFilter) -> Result<Vec<i64>> {
        let filter = filter.bind(&PRESENT);
        let database = self.database();
        let mut query = database.prepare_cached(&format!(
            "SELECT files.id {} AND {}",
            FileFilter::FROM,
            FileFilter::IN_STATES
        ))?;
        let ids = query.query_map(filter.parameters().as_slice(), |row| row.get(0))?;
        Ok(ids.collect::<rusqlite::Result<_>>()?)
    }

    /// The folders directly inside `within` that hold files.
    ///
    /// # Errors
    ///
    /// Fails if the database does.
    pub fn subfolders(&self, folder_id: i64, within: &Path) -> Result<Vec<SubfolderCount>> {
        let database = self.database();
        let mut query = database.prepare_cached(
            "SELECT parent, count(*) FROM files
             WHERE folder_id = ?1 AND state IN ('pending', 'kept', 'later') AND parent <> x''
             GROUP BY parent",
        )?;
        let mut rows = query.query(params![folder_id])?;
        let mut found = BTreeMap::<PathBuf, u64>::new();
        while let Some(row) = rows.next()? {
            let parent = read_path(row, "parent")?;
            let child = parent
                .strip_prefix(within)
                .ok()
                .and_then(|rest| rest.components().next());
            if let Some(child) = child {
                *found.entry(within.join(child)).or_default() += row.get::<_, u64>(1)?;
            }
        }
        Ok(found
            .into_iter()
            .map(|(path, files)| SubfolderCount { path, files })
            .collect())
    }

    /// The file types in one folder, or in all, most common first.
    ///
    /// # Errors
    ///
    /// Fails if the database does.
    pub fn extensions(&self, folder_id: Option<i64>) -> Result<Vec<ExtensionCount>> {
        let database = self.database();
        let mut query = database.prepare_cached(
            "SELECT ext, count(*) AS files FROM files
             WHERE (?1 IS NULL OR folder_id = ?1) AND state IN ('pending', 'kept', 'later')
             GROUP BY ext ORDER BY files DESC, ext LIMIT 200",
        )?;
        let rows = query.query_map(params![folder_id], |row| {
            Ok(ExtensionCount {
                extension: row.get(0)?,
                files: row.get(1)?,
            })
        })?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }
}
