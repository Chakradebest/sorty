//! Decisions and file operations, all of which can be undone.
//!
//! Each one follows the same order: check the file, write the plan to the
//! journal, change the disk, then record the result and the new state together.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{MutexGuard, PoisonError};

use rusqlite::{Connection, OptionalExtension, Row, params};
use sorty_platform::{FileId, OpenFile, Recycled, RestoreError, Snapshot, recycle, restore, times};

use crate::database::{blob, encode_id, now, parent_blob, read_id, read_path, sort_key};
use crate::names::{check_name, exists, extension, name_taken};
use crate::protected::contains;
use crate::{Engine, Error, Result, Step, UndoFailure};

pub type OperationId = i64;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FileState {
    Pending,
    Kept,
    Later,
    Moved,
    Trashed,
    /// Gone, and not by Sorty's doing.
    Missing,
}

impl FileState {
    const ALL: [(Self, &'static str); 6] = [
        (Self::Pending, "pending"),
        (Self::Kept, "kept"),
        (Self::Later, "later"),
        (Self::Moved, "moved"),
        (Self::Trashed, "trashed"),
        (Self::Missing, "missing"),
    ];

    pub(crate) fn name(self) -> &'static str {
        Self::ALL
            .iter()
            .find(|(state, _)| *state == self)
            .map_or("pending", |(_, name)| name)
    }

    fn parse(name: &str) -> Self {
        Self::ALL
            .iter()
            .find(|(_, known)| *known == name)
            .map_or(Self::Pending, |(state, _)| *state)
    }
}

/// A choice that doesn't change the disk.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Decision {
    Keep,
    Later,
    /// Back to undecided.
    Reset,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct IndexedFile {
    pub id: i64,
    pub folder_id: i64,
    pub path: PathBuf,
    pub size: u64,
    pub created: u64,
    pub modified: u64,
    pub cloud_only: bool,
    pub state: FileState,
    folder: PathBuf,
    identity: Option<FileId>,
}

impl IndexedFile {
    /// The reviewed folder this file belongs to.
    pub fn folder(&self) -> &Path {
        &self.folder
    }
}

/// What the user must agree to before several files are changed at once.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct BatchSummary {
    pub count: u64,
    pub bytes: u64,
}

pub type ItemResult = (i64, Result<OperationId>);

/// What `undo` and `redo` step through: this session's actions, newest last.
/// Each entry is one action of the user's, which may cover several files.
#[derive(Default)]
pub(crate) struct History {
    undo: Vec<Vec<OperationId>>,
    redo: Vec<Vec<OperationId>>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Kind {
    Decide,
    Move,
    Rename,
    Trash,
}

impl Kind {
    fn name(self) -> &'static str {
        match self {
            Self::Decide => "decide",
            Self::Move => "move",
            Self::Rename => "rename",
            Self::Trash => "trash",
        }
    }

    fn parse(name: &str) -> Self {
        match name {
            "move" => Self::Move,
            "rename" => Self::Rename,
            "trash" => Self::Trash,
            _ => Self::Decide,
        }
    }
}

/// A row of the journal.
#[derive(Clone, Debug)]
pub(crate) struct Operation {
    pub id: OperationId,
    pub kind: Kind,
    pub status: String,
    pub file_id: Option<i64>,
    pub previous: FileState,
    pub new: FileState,
    pub source: PathBuf,
    pub source_id: Option<FileId>,
    /// Where the file went: its new path, or its place in the Recycle Bin.
    pub dest: Option<PathBuf>,
    pub dest_id: Option<FileId>,
    pub size: u64,
}

impl Engine {
    pub(crate) fn history(&self) -> MutexGuard<'_, History> {
        self.history.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// # Errors
    ///
    /// Fails if there is no such file in the index.
    pub fn file(&self, id: i64) -> Result<IndexedFile> {
        self.database()
            .query_row(
                "SELECT files.*, folders.path AS folder FROM files
                 JOIN folders ON folders.id = folder_id WHERE files.id = ?1",
                [id],
                read_file,
            )
            .optional()?
            .ok_or(Error::Unknown("file"))
    }

    /// Which file an operation was about, unless its folder was removed since.
    ///
    /// # Errors
    ///
    /// Fails if there is no such operation.
    pub fn file_of(&self, operation: OperationId) -> Result<Option<i64>> {
        Ok(self.operation(operation)?.file_id)
    }

    /// Files in one state, oldest change first.
    ///
    /// # Errors
    ///
    /// Fails if the database does.
    pub fn files(&self, folder_id: i64, state: FileState, limit: u32) -> Result<Vec<IndexedFile>> {
        let database = self.database();
        let mut query = database.prepare_cached(
            "SELECT files.*, folders.path AS folder FROM files
             JOIN folders ON folders.id = folder_id
             WHERE folder_id = ?1 AND state = ?2 ORDER BY modified_at, files.id LIMIT ?3",
        )?;
        let rows = query.query_map(params![folder_id, state.name(), limit], read_file)?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// Records Keep, Later or a reset.
    ///
    /// # Errors
    ///
    /// Fails if the file isn't the one that was shown.
    pub fn decide(&self, file_id: i64, decision: Decision) -> Result<OperationId> {
        let mut history = self.history();
        let operation = self.decide_one(file_id, decision)?;
        history.did(vec![operation]);
        Ok(operation)
    }

    /// Moves a file into `folder`, under a new name if given.
    ///
    /// # Errors
    ///
    /// [`Error::NameTaken`] suggests a free name. On any error, the file is where
    /// it was.
    pub fn move_to(&self, file_id: i64, folder: &Path, name: Option<&str>) -> Result<OperationId> {
        let mut history = self.history();
        let operation = self.move_one(file_id, folder, name)?;
        history.did(vec![operation]);
        Ok(operation)
    }

    /// Renames a file in place.
    ///
    /// # Errors
    ///
    /// As [`Engine::move_to`].
    pub fn rename(&self, file_id: i64, name: &str) -> Result<OperationId> {
        let mut history = self.history();
        let operation = self.rename_one(file_id, name)?;
        history.did(vec![operation]);
        Ok(operation)
    }

    /// Moves a file to the Recycle Bin.
    ///
    /// # Errors
    ///
    /// [`Error::CannotRecycle`] if Windows can't. The file is then untouched; it's
    /// never deleted instead.
    pub fn trash(&self, file_id: i64) -> Result<OperationId> {
        let mut history = self.history();
        let operation = self.trash_one(file_id)?;
        history.did(vec![operation]);
        Ok(operation)
    }

    /// # Errors
    ///
    /// Fails if a file isn't in the index.
    pub fn summarize(&self, file_ids: &[i64]) -> Result<BatchSummary> {
        let mut summary = BatchSummary { count: 0, bytes: 0 };
        for id in file_ids {
            summary.count += 1;
            summary.bytes += self.file(*id)?.size;
        }
        Ok(summary)
    }

    /// Moves several files into one folder, as one action to undo.
    ///
    /// # Errors
    ///
    /// [`Error::NotConfirmed`] unless `confirmed` matches the files as they are
    /// now. After that, each file has its own result.
    pub fn move_many(
        &self,
        file_ids: &[i64],
        folder: &Path,
        confirmed: Option<BatchSummary>,
    ) -> Result<Vec<ItemResult>> {
        self.many(file_ids, confirmed, |id| self.move_one(id, folder, None))
    }

    /// Moves several files to the Recycle Bin, as one action to undo.
    ///
    /// # Errors
    ///
    /// As [`Engine::move_many`].
    pub fn trash_many(
        &self,
        file_ids: &[i64],
        confirmed: Option<BatchSummary>,
    ) -> Result<Vec<ItemResult>> {
        self.many(file_ids, confirmed, |id| self.trash_one(id))
    }

    pub(crate) fn many(
        &self,
        file_ids: &[i64],
        confirmed: Option<BatchSummary>,
        run: impl Fn(i64) -> Result<OperationId>,
    ) -> Result<Vec<ItemResult>> {
        let mut history = self.history();
        let summary = self.summarize(file_ids)?;
        if confirmed != Some(summary) {
            return Err(Error::NotConfirmed {
                count: summary.count,
                bytes: summary.bytes,
            });
        }
        let results: Vec<ItemResult> = file_ids.iter().map(|id| (*id, run(*id))).collect();
        let done: Vec<_> = results
            .iter()
            .filter_map(|(_, result)| result.as_ref().ok().copied())
            .collect();
        if let Some(first) = done.first() {
            for id in &done {
                self.database().execute(
                    "UPDATE operations SET batch_id = ?2 WHERE id = ?1",
                    [id, first],
                )?;
            }
            history.did(done);
        }
        Ok(results)
    }

    /// Reverses the last action of this session. Files in a batch that can't be
    /// put back stay where they are, and can be tried again.
    ///
    /// # Errors
    ///
    /// [`Error::CannotUndo`] says why, for the first file that failed.
    pub fn undo(&self) -> Result<Vec<OperationId>> {
        let mut history = self.history();
        let action = history.undo.pop().ok_or(Error::NothingToUndo)?;
        let mut undone = Vec::new();
        let mut left = Vec::new();
        let mut failure = None;
        for id in action.into_iter().rev() {
            match self.undo_one(id) {
                Ok(()) => undone.push(id),
                Err(error) => {
                    left.push(id);
                    failure = failure.or(Some(error));
                }
            }
        }
        if !left.is_empty() {
            left.reverse();
            history.undo.push(left);
        }
        if !undone.is_empty() {
            history.redo.push(undone.iter().rev().copied().collect());
        }
        failure.map_or(Ok(undone), Err)
    }

    /// Reverses any past operation, for the activity list.
    ///
    /// # Errors
    ///
    /// As [`Engine::undo`].
    pub fn undo_operation(&self, id: OperationId) -> Result<()> {
        let mut history = self.history();
        self.undo_one(id)?;
        for action in &mut history.undo {
            action.retain(|done| *done != id);
        }
        history.undo.retain(|action| !action.is_empty());
        Ok(())
    }

    /// Repeats the last undone action.
    ///
    /// # Errors
    ///
    /// As the original action.
    pub fn redo(&self) -> Result<Vec<OperationId>> {
        let mut history = self.history();
        let action = history.redo.pop().ok_or(Error::NothingToUndo)?;
        let mut done = Vec::new();
        let mut left = Vec::new();
        let mut failure = None;
        for id in action {
            match self.redo_one(id) {
                Ok(new) => done.push(new),
                Err(error) => {
                    left.push(id);
                    failure = failure.or(Some(error));
                }
            }
        }
        if !left.is_empty() {
            history.redo.push(left);
        }
        if !done.is_empty() {
            history.undo.push(done.clone());
        }
        failure.map_or(Ok(done), Err)
    }

    fn redo_one(&self, id: OperationId) -> Result<OperationId> {
        let operation = self.operation(id)?;
        let file_id = operation.file_id.ok_or(Error::FileMissing)?;
        let dest = operation.dest.as_deref();
        let name = dest
            .and_then(Path::file_name)
            .map(|name| name.to_string_lossy());
        match (operation.kind, dest.and_then(Path::parent), name) {
            (Kind::Move, Some(folder), name) => self.move_one(file_id, folder, name.as_deref()),
            (Kind::Rename, _, Some(name)) => self.rename_one(file_id, &name),
            (Kind::Trash, ..) => self.trash_one(file_id),
            _ => self.decide_one(
                file_id,
                match operation.new {
                    FileState::Kept => Decision::Keep,
                    FileState::Later => Decision::Later,
                    _ => Decision::Reset,
                },
            ),
        }
    }

    fn decide_one(&self, file_id: i64, decision: Decision) -> Result<OperationId> {
        let file = self.file(file_id)?;
        let (_, snapshot) = self.open_checked(&file)?;
        let state = match decision {
            Decision::Keep => FileState::Kept,
            Decision::Later => FileState::Later,
            Decision::Reset => FileState::Pending,
        };
        let mut database = self.database();
        let transaction = database.transaction()?;
        let id = plan(&transaction, Kind::Decide, &file, &snapshot, state, None)?;
        // The identity lets the decision follow the file if it's renamed elsewhere.
        set_state(&transaction, file.id, state, snapshot.id)?;
        finish(&transaction, id, "done")?;
        transaction.commit()?;
        Ok(id)
    }

    pub(crate) fn move_one(
        &self,
        file_id: i64,
        folder: &Path,
        name: Option<&str>,
    ) -> Result<OperationId> {
        if let Some(name) = name {
            check_name(name).map_err(Error::InvalidName)?;
        }
        let folder = fs::canonicalize(folder).map_err(|_| Error::FolderUnavailable)?;
        if !folder.is_dir() || self.options.protected.is_system(&folder) {
            return Err(Error::FolderUnavailable);
        }
        let file = self.file(file_id)?;
        let dest = match name {
            Some(name) => folder.join(name),
            None => folder.join(file.path.file_name().ok_or(Error::FileMissing)?),
        };
        self.relocate(&file, Kind::Move, FileState::Moved, &dest)
    }

    fn rename_one(&self, file_id: i64, name: &str) -> Result<OperationId> {
        check_name(name).map_err(Error::InvalidName)?;
        let file = self.file(file_id)?;
        let dest = file.path.with_file_name(name);
        self.relocate(&file, Kind::Rename, file.state, &dest)
    }

    fn relocate(
        &self,
        file: &IndexedFile,
        kind: Kind,
        state: FileState,
        dest: &Path,
    ) -> Result<OperationId> {
        if dest == file.path {
            return Err(Error::AlreadyThere);
        }
        let (open, snapshot) = self.open_checked(file)?;
        // Only a friendlier early answer: the move itself also refuses.
        let only_case_changes = contains(dest, &file.path) && contains(&file.path, dest);
        if exists(dest) && !only_case_changes {
            return Err(name_taken(dest));
        }
        let id = plan(&self.database(), kind, file, &snapshot, state, Some(dest))?;
        self.reached(Step::Planned);
        let moved = self.transfer(id, open, &file.path, dest, |identity| {
            self.record_dest(id, None, identity)
        });
        if let Err(error) = moved {
            self.failed(id, &error)?;
            return Err(error);
        }
        self.reached(Step::Changed);
        self.complete(id)?;
        Ok(id)
    }

    pub(crate) fn trash_one(&self, file_id: i64) -> Result<OperationId> {
        let file = self.file(file_id)?;
        // The Shell works with paths, so the file can't stay open.
        let (open, snapshot) = self.open_checked(&file)?;
        drop(open);
        let id = plan(
            &self.database(),
            Kind::Trash,
            &file,
            &snapshot,
            FileState::Trashed,
            None,
        )?;
        self.reached(Step::Planned);
        let recycled = match recycle(&file.path) {
            Ok(recycled) => recycled,
            Err(reason) => {
                let error = Error::CannotRecycle(reason);
                self.failed(id, &error)?;
                return Err(error);
            }
        };
        if snapshot.id.is_some() && recycled.id != snapshot.id {
            // Another program swapped the file in the last instant. Put it back.
            let restored = restore(&recycled, &file.path);
            if restored.is_ok() {
                self.failed(id, &Error::FileChanged)?;
                return Err(Error::FileChanged);
            }
        }
        self.reached(Step::Changed);
        self.record_dest(id, Some(&recycled.path), recycled.id)?;
        self.complete(id)?;
        Ok(id)
    }

    /// Opens a file and confirms it's the one the index describes. If it isn't,
    /// the index is corrected.
    pub(crate) fn open_checked(&self, file: &IndexedFile) -> Result<(OpenFile, Snapshot)> {
        // The folder may have been replaced by a link to somewhere else.
        let parent = file
            .path
            .parent()
            .and_then(|parent| fs::canonicalize(parent).ok());
        let Some(parent) = parent else {
            return Err(Error::FileMissing);
        };
        if !contains(&file.folder, &parent) {
            return Err(Error::FileChanged);
        }
        if matches!(file.state, FileState::Moved | FileState::Trashed) {
            return Err(Error::FileMissing);
        }
        let open = match OpenFile::open(&file.path).map_err(Error::from) {
            Err(Error::FileMissing) => {
                set_state(&self.database(), file.id, FileState::Missing, file.identity)?;
                return Err(Error::FileMissing);
            }
            result => result?,
        };
        let snapshot = open.snapshot()?;
        let same_file = file.identity.is_none() || file.identity == snapshot.id;
        if same_file && snapshot.size == file.size && snapshot.modified == file.modified {
            return Ok((open, snapshot));
        }
        self.database().execute(
            "UPDATE files SET size = ?2, created_at = ?3, modified_at = ?4, identity = NULL WHERE id = ?1",
            params![file.id, snapshot.size as i64, snapshot.created as i64, snapshot.modified as i64],
        )?;
        Err(Error::FileChanged)
    }

    fn undo_one(&self, id: OperationId) -> Result<()> {
        let operation = self.operation(id)?;
        if operation.status != "done" {
            return Err(Error::NothingToUndo);
        }
        let refuse = |failure| Err(Error::CannotUndo(failure));
        if operation.kind == Kind::Decide {
            // Nothing on disk to reverse, so the file is whatever it is now.
            let file = operation
                .file_id
                .map(|file_id| self.file(file_id))
                .transpose()?;
            return self.complete_undo(&operation, file.and_then(|file| file.identity));
        }
        let Some(dest) = &operation.dest else {
            return refuse(UndoFailure::NotInRecycleBin);
        };
        if operation.kind == Kind::Trash {
            self.set_status(id, "undoing")?;
            let item = Recycled {
                path: dest.clone(),
                id: operation.dest_id,
            };
            self.reached(Step::Planned);
            let failure = match restore(&item, &operation.source) {
                Ok(()) => {
                    self.reached(Step::Changed);
                    return self.complete_undo(&operation, operation.source_id);
                }
                Err(RestoreError::NameTaken) => UndoFailure::NameTaken,
                Err(RestoreError::NotInRecycleBin) => UndoFailure::NotInRecycleBin,
                Err(RestoreError::OriginalFolderMissing) => UndoFailure::OriginalFolderMissing,
                Err(RestoreError::Io(error)) => {
                    self.set_status(id, "done")?;
                    return Err(error.into());
                }
            };
            self.set_status(id, "done")?;
            return refuse(failure);
        }

        let open = match OpenFile::open(dest).map_err(Error::from) {
            Err(Error::FileMissing) => return refuse(UndoFailure::FileMoved),
            result => result?,
        };
        // Edits made since are fine; it's still the user's file going back.
        let found = open.snapshot()?;
        // FAT drives have no identities, so there the size has to do.
        let same = match operation.dest_id {
            Some(id) => found.id == Some(id),
            None => found.size == operation.size,
        };
        if !same {
            return refuse(UndoFailure::FileMoved);
        }
        let parent = operation.source.parent().ok_or(Error::FolderUnavailable)?;
        if !parent.is_dir() {
            return refuse(UndoFailure::OriginalFolderMissing);
        }
        self.set_status(id, "undoing")?;
        self.reached(Step::Planned);
        let mut source_id = operation.source_id;
        let moved = self.transfer(id, open, dest, &operation.source, |identity| {
            source_id = identity;
            self.database().execute(
                "UPDATE operations SET source_identity = ?2 WHERE id = ?1",
                params![id, encode_id(identity)],
            )?;
            Ok(())
        });
        match moved {
            Ok(()) => {
                self.reached(Step::Changed);
                self.complete_undo(&operation, source_id)
            }
            Err(error) => {
                self.set_status(id, "done")?;
                match error {
                    Error::NameTaken { .. } => refuse(UndoFailure::NameTaken),
                    error => Err(error),
                }
            }
        }
    }

    pub(crate) fn operation(&self, id: OperationId) -> Result<Operation> {
        self.database()
            .query_row(
                "SELECT * FROM operations WHERE id = ?1",
                [id],
                read_operation,
            )
            .optional()?
            .ok_or(Error::Unknown("operation"))
    }

    pub(crate) fn record_dest(
        &self,
        id: OperationId,
        path: Option<&Path>,
        identity: Option<FileId>,
    ) -> Result<()> {
        self.database().execute(
            "UPDATE operations SET dest_path = coalesce(?2, dest_path), dest_identity = ?3 WHERE id = ?1",
            params![id, path.map(blob), encode_id(identity)],
        )?;
        Ok(())
    }

    fn set_status(&self, id: OperationId, status: &str) -> Result<()> {
        finish(&self.database(), id, status)
    }

    pub(crate) fn failed(&self, id: OperationId, error: &Error) -> Result<()> {
        self.database().execute(
            "UPDATE operations SET status = 'failed', error = ?2, finished_at = ?3 WHERE id = ?1",
            params![id, error.to_string(), now()],
        )?;
        Ok(())
    }

    /// Records that the disk part succeeded: journal and index change together.
    pub(crate) fn complete(&self, id: OperationId) -> Result<()> {
        let operation = self.operation(id)?;
        let mut database = self.database();
        let transaction = database.transaction()?;
        if let Some(file_id) = operation.file_id {
            match (operation.kind, &operation.dest) {
                (Kind::Rename, Some(dest)) => {
                    set_path(&transaction, file_id, dest, operation.dest_id)?;
                }
                (Kind::Move, Some(dest)) => {
                    set_state(&transaction, file_id, FileState::Moved, operation.source_id)?;
                    add_sorted_file(&transaction, dest, operation.dest_id)?;
                }
                _ => set_state(&transaction, file_id, operation.new, operation.source_id)?,
            }
        }
        finish(&transaction, id, "done")?;
        transaction.commit()?;
        Ok(())
    }

    pub(crate) fn complete_undo(
        &self,
        operation: &Operation,
        source_id: Option<FileId>,
    ) -> Result<()> {
        let mut database = self.database();
        let transaction = database.transaction()?;
        if let (Kind::Move, Some(dest)) = (operation.kind, &operation.dest) {
            remove_row(&transaction, dest)?;
        }
        if let Some(file_id) = operation.file_id {
            if operation.kind == Kind::Rename {
                set_path(&transaction, file_id, &operation.source, source_id)?;
            }
            // The file may have been edited in between.
            if let Ok(metadata) = fs::metadata(&operation.source) {
                let (created, modified) = times(&metadata);
                transaction.execute(
                    "UPDATE files SET size = ?2, created_at = ?3, modified_at = ?4 WHERE id = ?1",
                    params![
                        file_id,
                        metadata.len() as i64,
                        created as i64,
                        modified as i64
                    ],
                )?;
            }
            set_state(&transaction, file_id, operation.previous, source_id)?;
        }
        if operation.kind != Kind::Decide && source_id != operation.source_id {
            // Coming back from another drive made it a new file to Windows.
            // Earlier operations on it must still recognize it.
            for column in ["source_identity", "dest_identity"] {
                transaction.execute(
                    &format!("UPDATE operations SET {column} = ?2 WHERE {column} = ?1"),
                    params![encode_id(operation.source_id), encode_id(source_id)],
                )?;
            }
        }
        finish(&transaction, operation.id, "undone")?;
        transaction.commit()?;
        Ok(())
    }
}

impl History {
    fn did(&mut self, action: Vec<OperationId>) {
        self.undo.push(action);
        self.redo.clear();
    }
}

fn plan(
    database: &Connection,
    kind: Kind,
    file: &IndexedFile,
    snapshot: &Snapshot,
    new: FileState,
    dest: Option<&Path>,
) -> Result<OperationId> {
    database.execute(
        "INSERT INTO operations (batch_id, kind, status, file_id, previous_state, new_state,
                                 source_path, source_identity, dest_path, size, created_at)
         VALUES (0, ?1, 'executing', ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![
            kind.name(),
            file.id,
            file.state.name(),
            new.name(),
            blob(&file.path),
            encode_id(snapshot.id),
            dest.map(blob),
            snapshot.size as i64,
            now(),
        ],
    )?;
    let id = database.last_insert_rowid();
    database.execute("UPDATE operations SET batch_id = id WHERE id = ?1", [id])?;
    Ok(id)
}

pub(crate) fn finish(database: &Connection, id: OperationId, status: &str) -> Result<()> {
    database.execute(
        "UPDATE operations SET status = ?2, finished_at = ?3 WHERE id = ?1",
        params![id, status, now()],
    )?;
    Ok(())
}

const CURRENT_SCAN: &str = "(SELECT scan FROM folders WHERE folders.id = folder_id)";

fn set_state(
    database: &Connection,
    id: i64,
    state: FileState,
    identity: Option<FileId>,
) -> Result<()> {
    database.execute(
        &format!(
            "UPDATE files SET state = ?2, state_at = ?3, identity = ?4, touched_scan = {CURRENT_SCAN}
             WHERE id = ?1"
        ),
        params![id, state.name(), now(), encode_id(identity)],
    )?;
    Ok(())
}

/// Gives a row a new path in the same folder.
fn set_path(database: &Connection, id: i64, path: &Path, identity: Option<FileId>) -> Result<()> {
    let folder: PathBuf = database.query_row(
        "SELECT path FROM folders WHERE id = (SELECT folder_id FROM files WHERE id = ?1)",
        [id],
        |row| read_path(row, "path"),
    )?;
    let Ok(rel_path) = path.strip_prefix(&folder) else {
        return Err(Error::FolderUnavailable);
    };
    // The file is there now, so any other row for this path is out of date.
    database.execute(
        "DELETE FROM files WHERE rel_path = ?2 AND id <> ?1
            AND folder_id = (SELECT folder_id FROM files WHERE id = ?1)",
        params![id, blob(rel_path)],
    )?;
    database.execute(
        &format!(
            "UPDATE files SET rel_path = ?2, name = ?3, ext = ?4, identity = ?5, sort_name = ?6,
                touched_scan = {CURRENT_SCAN} WHERE id = ?1"
        ),
        params![
            id,
            blob(rel_path),
            rel_path.file_name().unwrap_or_default().to_string_lossy(),
            extension(rel_path),
            encode_id(identity),
            sort_key(&rel_path.file_name().unwrap_or_default().to_string_lossy()),
        ],
    )?;
    Ok(())
}

/// A file moved into a folder that is also being reviewed has already been
/// decided on, so it arrives there as kept.
fn add_sorted_file(database: &Connection, path: &Path, identity: Option<FileId>) -> Result<()> {
    let Some((folder_id, rel_path)) = reviewed_folder(database, path)? else {
        return Ok(());
    };
    let Ok(metadata) = fs::symlink_metadata(path) else {
        return Ok(());
    };
    let (created, modified) = times(&metadata);
    database.execute(
        "DELETE FROM files WHERE folder_id = ?1 AND rel_path = ?2",
        params![folder_id, blob(&rel_path)],
    )?;
    database.execute(
        "INSERT INTO files (folder_id, rel_path, parent, sort_name, name, ext, size, created_at, modified_at, cloud_only,
                            identity, state, state_at, first_scan, last_seen_scan, touched_scan)
         SELECT id, ?2, ?10, ?11, ?3, ?4, ?5, ?6, ?7, 0, ?8, 'kept', ?9, scan, scan, scan FROM folders WHERE id = ?1",
        params![
            folder_id,
            blob(&rel_path),
            rel_path.file_name().unwrap_or_default().to_string_lossy(),
            extension(&rel_path),
            metadata.len() as i64,
            created as i64,
            modified as i64,
            encode_id(identity),
            now(),
            parent_blob(&rel_path),
            sort_key(&rel_path.file_name().unwrap_or_default().to_string_lossy()),
        ],
    )?;
    Ok(())
}

fn remove_row(database: &Connection, path: &Path) -> Result<()> {
    if let Some((folder_id, rel_path)) = reviewed_folder(database, path)? {
        database.execute(
            "DELETE FROM files WHERE folder_id = ?1 AND rel_path = ?2",
            params![folder_id, blob(&rel_path)],
        )?;
    }
    Ok(())
}

fn reviewed_folder(database: &Connection, path: &Path) -> Result<Option<(i64, PathBuf)>> {
    let mut query = database.prepare_cached("SELECT id, path, include_subfolders FROM folders")?;
    let mut rows = query.query([])?;
    while let Some(row) = rows.next()? {
        if let Ok(rel_path) = path.strip_prefix(read_path(row, "path")?)
            && (row.get("include_subfolders")? || rel_path.components().count() == 1)
        {
            return Ok(Some((row.get("id")?, rel_path.to_path_buf())));
        }
    }
    Ok(None)
}

pub(crate) fn read_file(row: &Row<'_>) -> rusqlite::Result<IndexedFile> {
    let folder = read_path(row, "folder")?;
    Ok(IndexedFile {
        id: row.get("id")?,
        folder_id: row.get("folder_id")?,
        path: folder.join(read_path(row, "rel_path")?),
        size: row.get::<_, i64>("size")? as u64,
        created: row.get::<_, i64>("created_at")? as u64,
        modified: row.get::<_, i64>("modified_at")? as u64,
        cloud_only: row.get("cloud_only")?,
        state: FileState::parse(row.get_ref("state")?.as_str()?),
        folder,
        identity: read_id(row, "identity")?,
    })
}

pub(crate) fn read_operation(row: &Row<'_>) -> rusqlite::Result<Operation> {
    let dest: Option<Vec<u8>> = row.get("dest_path")?;
    Ok(Operation {
        id: row.get("id")?,
        kind: Kind::parse(row.get_ref("kind")?.as_str()?),
        status: row.get("status")?,
        file_id: row.get("file_id")?,
        previous: FileState::parse(row.get_ref("previous_state")?.as_str()?),
        new: FileState::parse(row.get_ref("new_state")?.as_str()?),
        source: read_path(row, "source_path")?,
        source_id: read_id(row, "source_identity")?,
        dest: dest.map(|bytes| sorty_platform::decode_path(&bytes)),
        dest_id: read_id(row, "dest_identity")?,
        size: row.get("size")?,
    })
}
