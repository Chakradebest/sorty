use std::path::Path;
use std::sync::{Mutex, MutexGuard, PoisonError};

use rusqlite::Connection;

use crate::operations::History;
use crate::protected::ProtectedPaths;
use crate::rules::Plan;
use crate::{RecoveryReport, Result, database};

/// Points inside a file operation, in order. Tests stop the process at each one
/// to prove that recovery works.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Step {
    /// The journal has the plan. The disk is untouched.
    Planned,
    /// A copy exists under a temporary name.
    Copied,
    /// The copy has its final name. The original still exists.
    Placed,
    /// The disk is done. The journal doesn't know yet.
    Changed,
}

#[derive(Default)]
pub struct Options {
    pub protected: ProtectedPaths,
    /// Copies even within a drive, so tests can cover moves between drives.
    pub always_copy: bool,
    pub on_step: Option<Box<dyn Fn(Step) + Send + Sync>>,
}

/// The file engine. Methods block, so call them off the interface's thread.
pub struct Engine {
    database: Mutex<Connection>,
    /// Holding this makes file operations run one at a time.
    pub(crate) history: Mutex<History>,
    pub(crate) options: Options,
    /// What the rules would do, as last shown to the user.
    pub(crate) plan: Mutex<Option<Plan>>,
}

impl Engine {
    /// Opens the engine and resolves anything a crash left unfinished.
    ///
    /// # Errors
    ///
    /// Fails if the database can't be opened or created.
    pub fn open(database: &Path, options: Options) -> Result<(Self, RecoveryReport)> {
        let engine = Self {
            database: Mutex::new(database::open(database)?),
            history: Mutex::default(),
            options,
            plan: Mutex::default(),
        };
        let report = engine.recover()?;
        Ok((engine, report))
    }

    /// Never hold this while touching the user's files: a slow drive would
    /// freeze everything else.
    pub(crate) fn database(&self) -> MutexGuard<'_, Connection> {
        // A panic can't leave SQLite half-changed: its transaction rolls back.
        self.database.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub(crate) fn reached(&self, step: Step) {
        if let Some(on_step) = &self.options.on_step {
            on_step(step);
        }
    }
}
