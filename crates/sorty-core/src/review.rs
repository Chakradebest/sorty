use std::fs::{self, File};
use std::io::ErrorKind;

use rusqlite::named_params;
use sorty_platform::extended;

use crate::browse::json_list;
use crate::operations::read_file;
use crate::protected::contains;
use crate::{Engine, Error, FileFilter, FileState, IndexedFile, Result};

/// Which files to go through, one at a time.
#[derive(Clone, Debug)]
pub struct QueueRequest {
    pub filter: FileFilter,
    /// `Pending` for the inbox, `Later` for files set aside.
    pub state: FileState,
    /// Skipped in this session, so not offered again yet.
    pub skipped: Vec<i64>,
    /// Shown first if it's in the queue: a file that was just put back.
    pub first: Option<i64>,
    pub limit: u32,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Queue {
    pub files: Vec<IndexedFile>,
    /// All files left, except the skipped ones.
    pub remaining: u64,
}

impl Engine {
    /// The next files to review, grouped and in the order set by the user.
    ///
    /// # Errors
    ///
    /// Fails if the database does.
    pub fn queue(&self, request: &QueueRequest) -> Result<Queue> {
        let settings = self.settings()?;
        let (group, order) = (settings.group.sql(), settings.order.sql());
        // The user can pick a file they decided on earlier, to think again.
        let from = format!(
            "{} AND files.id NOT IN (SELECT value FROM json_each(:skipped))
                AND ({} OR (files.id = :first AND state IN ('pending', 'kept', 'later')))",
            FileFilter::FROM,
            FileFilter::IN_STATES
        );
        let skipped = json_list(&request.skipped);
        let filter = request.filter.bind(&[request.state]);
        let database = self.database();
        let mut parameters = filter.parameters();
        parameters.push((":skipped", &skipped));
        parameters.push((":first", &request.first));
        let remaining = database
            .prepare_cached(&format!("SELECT count(*) {from}"))?
            .query_row(parameters.as_slice(), |row| row.get(0))?;
        parameters.extend_from_slice(named_params! {
            ":limit": request.limit,
        });
        let mut query = database.prepare_cached(&format!(
            "SELECT files.*, folders.path AS folder {from}
             ORDER BY files.id = :first DESC, {group}{order}, files.id
             LIMIT :limit"
        ))?;
        let rows = query.query_map(parameters.as_slice(), read_file)?;
        Ok(Queue {
            files: rows.collect::<rusqlite::Result<_>>()?,
            remaining,
        })
    }

    /// Opens a file for a preview. Other programs can still change, move or
    /// delete it meanwhile.
    ///
    /// # Errors
    ///
    /// [`Error::Online`] if that would download the file and `download` is false.
    pub fn open_for_preview(&self, file_id: i64, download: bool) -> Result<(IndexedFile, File)> {
        let file = self.file(file_id)?;
        if matches!(file.state, FileState::Moved | FileState::Trashed) {
            return Err(Error::FileMissing);
        }
        if file.cloud_only && !download {
            return Err(Error::Online);
        }
        // The folder may have been replaced by a link to somewhere else.
        let parent = file.path.parent().map(fs::canonicalize);
        let Some(Ok(parent)) = parent else {
            return Err(Error::FileMissing);
        };
        let path = extended(&file.path);
        let is_file = path
            .symlink_metadata()
            .is_ok_and(|metadata| metadata.is_file());
        if !is_file || !contains(file.folder(), &parent) {
            return Err(Error::FileMissing);
        }
        // The standard library shares reading, writing and deleting by default.
        let open = File::open(path).map_err(|error| match error.kind() {
            ErrorKind::NotFound => Error::FileMissing,
            _ => error.into(),
        })?;
        Ok((file, open))
    }
}
