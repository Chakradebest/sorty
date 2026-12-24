//! Sorty's file engine.
//!
//! [`Engine`] owns the index, the journal and every change to the user's files.
//! It knows nothing about windows or the interface.

mod activity;
mod browse;
mod contents;
mod database;
mod destinations;
mod duplicates;
mod engine;
mod error;
mod folders;
mod grouping;
mod index;
mod names;
mod operations;
mod protected;
mod recovery;
mod review;
mod rules;
mod settings;
mod transfer;

pub use activity::{Activity, ActivityKind, ActivityStatus};
pub use browse::{ExtensionCount, FileFilter, Page, PageRequest, Sort};
pub use contents::{FolderSize, Subfolder};
pub use destinations::Destination;
pub use duplicates::DuplicateGroup;
pub use engine::{Engine, Options, Step};
pub use error::{Error, FolderRefusal, NameProblem, Result, UndoFailure};
pub use folders::{Folder, FolderCounts};
pub use grouping::{FileGroup, Group, KINDS, SIZES};
pub use index::ScanSummary;
pub use names::{check_name, display_name};
pub use operations::{BatchSummary, Decision, FileState, IndexedFile, ItemResult, OperationId};
pub use protected::ProtectedPaths;
pub use recovery::{Interrupted, RecoveryReport};
pub use review::{Queue, QueueRequest};
pub use rules::{Plan, PlannedMove, Rule, RuleDraft};
pub use settings::{ReviewGroup, ReviewOrder, Settings};
pub use sorty_platform::RecycleError;
