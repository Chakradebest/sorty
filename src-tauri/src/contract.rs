//! What crosses between the backend and the interface. The TypeScript side is
//! generated from here into `src/ipc/generated` by `cargo test`.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use sorty_core::{
    BatchSummary, Error, FileFilter, FileState, FolderRefusal, Group, IndexedFile, NameProblem,
    PageRequest, RecycleError, RuleDraft, Settings, Sort, UndoFailure, display_name,
};
use sorty_platform::{decode_path, encode_path};

use crate::preview::{extension, kind_of};

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub struct Folder {
    #[cfg_attr(test, ts(type = "number"))]
    pub id: i64,
    pub name: String,
    /// For display only. The backend never accepts a path.
    pub path: String,
    pub available: bool,
    pub include_subfolders: bool,
    /// Milliseconds since 1970.
    #[cfg_attr(test, ts(type = "number | null"))]
    pub last_scan_at: Option<i64>,
    /// Subfolders Windows wouldn't let Sorty read.
    #[cfg_attr(test, ts(type = "number"))]
    pub unreadable: u64,
    #[cfg_attr(test, ts(type = "number"))]
    pub pending: u64,
    #[cfg_attr(test, ts(type = "number"))]
    pub kept: u64,
    #[cfg_attr(test, ts(type = "number"))]
    pub later: u64,
    #[cfg_attr(test, ts(type = "number"))]
    pub bytes: u64,
}

impl From<sorty_core::Folder> for Folder {
    fn from(folder: sorty_core::Folder) -> Self {
        let path = display_path(&folder.path);
        Self {
            id: folder.id,
            name: folder
                .path
                .file_name()
                .map_or_else(|| path.clone(), display_name),
            path,
            available: folder.available,
            include_subfolders: folder.include_subfolders,
            last_scan_at: folder.last_scan_at,
            unreadable: folder.unreadable,
            pending: folder.counts.pending,
            kept: folder.counts.kept,
            later: folder.counts.later,
            bytes: folder.counts.bytes,
        }
    }
}

/// Sent as the `scan` event.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub struct ScanEvent {
    #[cfg_attr(test, ts(type = "number"))]
    pub folder_id: i64,
    #[cfg_attr(test, ts(type = "number"))]
    pub files: u64,
    pub running: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub enum PreviewKind {
    Image,
    Pdf,
    Video,
    Audio,
    Text,
    /// Windows' thumbnail or icon.
    Other,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub struct ReviewFile {
    #[cfg_attr(test, ts(type = "number"))]
    pub id: i64,
    pub name: String,
    /// The folder it's in. For display only.
    pub location: String,
    /// Windows' name for the type, such as "PNG File".
    pub type_name: String,
    pub kind: PreviewKind,
    #[cfg_attr(test, ts(type = "number"))]
    pub size: u64,
    /// Milliseconds since 1970.
    #[cfg_attr(test, ts(type = "number"))]
    pub created_at: i64,
    #[cfg_attr(test, ts(type = "number"))]
    pub modified_at: i64,
    /// Not on this PC. A preview would download it.
    pub online_only: bool,
    pub state: Decided,
}

impl From<IndexedFile> for ReviewFile {
    fn from(file: IndexedFile) -> Self {
        let name = file.path.file_name().unwrap_or_default();
        Self {
            id: file.id,
            name: display_name(name),
            location: file.path.parent().map(display_path).unwrap_or_default(),
            type_name: sorty_platform::shell::type_name(name),
            kind: kind_of(&extension(&file.path)).0,
            size: file.size,
            created_at: to_milliseconds(file.created),
            modified_at: to_milliseconds(file.modified),
            online_only: file.cloud_only,
            state: match file.state {
                FileState::Kept => Decided::Kept,
                FileState::Later => Decided::Later,
                _ => Decided::No,
            },
        }
    }
}

/// From Windows' 100 ns intervals since 1601 to milliseconds since 1970.
fn to_milliseconds(time: u64) -> i64 {
    (time / 10_000) as i64 - 11_644_473_600_000
}

fn from_milliseconds(time: i64) -> u64 {
    u64::try_from(time + 11_644_473_600_000).unwrap_or_default() * 10_000
}

/// A smaller sheet of glass on the window's own, such as the sidebar.
#[derive(Clone, Copy, Debug, Deserialize)]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
#[cfg_attr(not(windows), allow(dead_code))]
pub struct LiveGlassPane {
    /// Left, top, right and bottom.
    pub area: [f32; 4],
    pub radius: f32,
    pub frost: f32,
    pub edge: f32,
    pub reach: f32,
}

/// Glass over what is behind the window. Lengths are in screen pixels, shares from 0 to 1.
#[derive(Clone, Debug, Deserialize)]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
#[cfg_attr(not(windows), allow(dead_code))]
pub struct LiveGlassLook {
    pub frost: f32,
    pub reach: f32,
    pub edge: f32,
    pub split: f32,
    pub splay: f32,
    pub panes: Vec<LiveGlassPane>,
}

/// The desktop's wallpaper. Lengths are in screen pixels.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub struct WallpaperView {
    /// Changes with the picture, so that an old one isn't shown.
    pub version: u32,
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
    #[cfg_attr(test, ts(type = "'fill' | 'fit' | 'stretch' | 'center' | 'tile'"))]
    pub fit: &'static str,
    /// As CSS writes it.
    pub color: String,
}

/// Without the `\\?\` that Sorty uses internally.
fn display_path(path: &Path) -> String {
    let path = display_name(path.as_os_str());
    match path.strip_prefix(r"\\?\UNC\") {
        Some(share) => format!(r"\\{share}"),
        None => path.trim_start_matches(r"\\?\").to_owned(),
    }
}

#[derive(Clone, Debug, Serialize)]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub struct ReviewQueue {
    /// The current file and the ones after it, for loading ahead.
    pub files: Vec<ReviewFile>,
    #[cfg_attr(test, ts(type = "number"))]
    pub remaining: u64,
}

#[derive(Clone, Debug, Serialize)]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub struct Destination {
    #[cfg_attr(test, ts(type = "number"))]
    pub id: i64,
    pub name: String,
    pub path: String,
}

impl From<sorty_core::Destination> for Destination {
    fn from(folder: sorty_core::Destination) -> Self {
        let path = display_path(&folder.path);
        Self {
            id: folder.id,
            name: folder
                .path
                .file_name()
                .map_or_else(|| path.clone(), display_name),
            path,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub struct TextPreview {
    pub text: String,
    /// The file is longer than what is shown.
    pub truncated: bool,
}

/// What a crash left behind, found at launch.
#[derive(Clone, Debug, Default, Serialize)]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub struct Recovery {
    /// Interrupted actions that Sorty sorted out by itself.
    pub resolved: usize,
    /// Ones where two copies exist, or the file couldn't be found.
    pub unclear: Vec<UnclearFile>,
}

#[derive(Clone, Debug, Serialize)]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub struct UnclearFile {
    pub name: String,
    pub source: String,
    pub destination: Option<String>,
}

impl From<sorty_core::Interrupted> for UnclearFile {
    fn from(operation: sorty_core::Interrupted) -> Self {
        Self {
            name: operation
                .source
                .file_name()
                .map(display_name)
                .unwrap_or_default(),
            source: display_path(&operation.source),
            destination: operation.destination.as_deref().map(display_path),
        }
    }
}

/// What was decided about a file that is still in its folder.
#[derive(Clone, Copy, Debug, Serialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub enum Decided {
    No,
    Kept,
    Later,
}

/// Which files to list.
#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub struct FileQuery {
    #[cfg_attr(test, ts(type = "number | null"))]
    pub folder_id: Option<i64>,
    /// The `key` of a subfolder, or empty for the folder itself.
    pub within: String,
    /// Also files in subfolders.
    pub recursive: bool,
    pub text: String,
    pub extensions: Vec<String>,
}

impl From<FileQuery> for FileFilter {
    fn from(query: FileQuery) -> Self {
        Self {
            folder_id: query.folder_id,
            within: Some(path_from_key(&query.within)),
            recursive: query.recursive,
            text: query.text,
            extensions: query.extensions,
        }
    }
}

/// Subfolders are named by a key, because not every path survives as text. It filters
/// the index, and the engine checks that it stays inside its folder before listing it.
pub fn path_from_key(key: &str) -> PathBuf {
    let digits = key.as_bytes().as_chunks::<2>().0;
    let bytes: Option<Vec<u8>> = digits
        .iter()
        .map(|pair| u8::from_str_radix(std::str::from_utf8(pair).ok()?, 16).ok())
        .collect();
    decode_path(&bytes.unwrap_or_default())
}

fn key_of(path: &Path) -> String {
    encode_path(path)
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub enum SortBy {
    Modified,
    Created,
    Size,
    Name,
    Type,
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub enum GroupBy {
    None,
    Kind,
    Type,
    Date,
    Size,
    Name,
    Folder,
    Status,
}

impl From<GroupBy> for Group {
    fn from(group: GroupBy) -> Self {
        match group {
            GroupBy::None => Self::None,
            GroupBy::Kind => Self::Kind,
            GroupBy::Type => Self::Type,
            GroupBy::Date => Self::Date,
            GroupBy::Size => Self::Size,
            GroupBy::Name => Self::Name,
            GroupBy::Folder => Self::Folder,
            GroupBy::Status => Self::Status,
        }
    }
}

/// How a list is sorted and grouped.
#[derive(Clone, Debug, Deserialize)]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub struct ListOrder {
    pub sort: SortBy,
    pub descending: bool,
    pub group: GroupBy,
    /// When each period began, latest first, in milliseconds since 1970. Only the
    /// interface knows the user's time zone.
    #[cfg_attr(test, ts(type = "Array<number>"))]
    pub days: Vec<i64>,
}

impl ListOrder {
    pub fn request(self, query: FileQuery, offset: u32, limit: u32) -> PageRequest {
        PageRequest {
            filter: query.into(),
            sort: self.sort.into(),
            descending: self.descending,
            group: self.group.into(),
            days: self.days.into_iter().map(from_milliseconds).collect(),
            offset,
            limit,
        }
    }
}

/// Files that stand together in a list.
#[derive(Clone, Debug, Serialize)]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub struct FileGroup {
    /// Its meaning depends on what they are grouped by; see `Group` in the engine.
    pub key: String,
    /// The folder, if they are grouped by it: relative to the one the user added, or
    /// in full where files come from several.
    pub folder: Option<String>,
    #[cfg_attr(test, ts(type = "number"))]
    pub files: u64,
    #[cfg_attr(test, ts(type = "number"))]
    pub bytes: u64,
}

impl FileGroup {
    pub fn new(group: sorty_core::FileGroup, in_one_folder: bool) -> Self {
        let (key, folder) = match group.folder {
            None => (group.key, None),
            Some((root, inside)) => (
                format!("{} {}", key_of(&root), key_of(&inside)),
                Some(if in_one_folder {
                    inside.to_string_lossy().into_owned()
                } else {
                    display_path(&root.join(inside))
                }),
            ),
        };
        Self {
            key,
            folder,
            files: group.files,
            bytes: group.bytes,
        }
    }
}

impl From<SortBy> for Sort {
    fn from(sort: SortBy) -> Self {
        match sort {
            SortBy::Modified => Self::Modified,
            SortBy::Created => Self::Created,
            SortBy::Size => Self::Size,
            SortBy::Name => Self::Name,
            SortBy::Type => Self::Type,
        }
    }
}

#[derive(Clone, Debug, Serialize)]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub struct FilePage {
    pub files: Vec<ReviewFile>,
    #[cfg_attr(test, ts(type = "number"))]
    pub total: u64,
    #[cfg_attr(test, ts(type = "number"))]
    pub bytes: u64,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub struct Subfolder {
    pub key: String,
    pub name: String,
    /// For display only.
    pub path: String,
    /// Files Sorty knows in it, however deep.
    #[cfg_attr(test, ts(type = "number"))]
    pub files: u64,
    /// Those of them that aren't decided yet.
    #[cfg_attr(test, ts(type = "number"))]
    pub pending: u64,
    #[cfg_attr(test, ts(type = "number"))]
    pub modified_at: i64,
}

impl From<sorty_core::Subfolder> for Subfolder {
    fn from(folder: sorty_core::Subfolder) -> Self {
        Self {
            key: key_of(&folder.path),
            name: folder
                .path
                .file_name()
                .map(display_name)
                .unwrap_or_default(),
            path: display_path(&folder.full_path),
            files: folder.files,
            pending: folder.pending,
            modified_at: to_milliseconds(folder.modified),
        }
    }
}

/// Sent as the `folder-size` event when a subfolder has been measured.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub struct FolderSizeEvent {
    #[cfg_attr(test, ts(type = "number"))]
    pub folder_id: i64,
    pub key: String,
    /// Everything in it on the disk, hidden files too.
    #[cfg_attr(test, ts(type = "number"))]
    pub bytes: u64,
    #[cfg_attr(test, ts(type = "number"))]
    pub files: u64,
    /// False if something in it couldn't be read, so there may be more.
    pub complete: bool,
}

impl FolderSizeEvent {
    pub fn new(folder_id: i64, path: &Path, size: sorty_core::FolderSize) -> Self {
        Self {
            folder_id,
            key: key_of(path),
            bytes: size.bytes,
            files: size.files,
            complete: size.complete,
        }
    }
}

#[derive(Clone, Debug, Serialize)]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub struct FileType {
    pub extension: String,
    #[cfg_attr(test, ts(type = "number"))]
    pub files: u64,
}

/// How many files, and how large. Sent back to confirm an action on them.
#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub struct Summary {
    #[cfg_attr(test, ts(type = "number"))]
    pub count: u64,
    #[cfg_attr(test, ts(type = "number"))]
    pub bytes: u64,
}

impl From<BatchSummary> for Summary {
    fn from(summary: BatchSummary) -> Self {
        Self {
            count: summary.count,
            bytes: summary.bytes,
        }
    }
}

impl From<Summary> for BatchSummary {
    fn from(summary: Summary) -> Self {
        Self {
            count: summary.count,
            bytes: summary.bytes,
        }
    }
}

/// What became of an action on several files.
#[derive(Clone, Debug, Serialize)]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub struct BatchResult {
    /// The operations that succeeded, for undoing them.
    #[cfg_attr(test, ts(type = "number[]"))]
    pub done: Vec<i64>,
    pub failed: Vec<FailedFile>,
}

#[derive(Clone, Debug, Serialize)]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub struct FailedFile {
    pub name: String,
    pub error: AppError,
}

#[derive(Clone, Copy, Debug, Serialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub enum ActivityKind {
    Move,
    Rename,
    Trash,
}

#[derive(Clone, Copy, Debug, Serialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub enum ActivityStatus {
    Done,
    Undone,
    Failed,
    Unclear,
}

#[derive(Clone, Debug, Serialize)]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub struct ActivityEntry {
    #[cfg_attr(test, ts(type = "number"))]
    pub id: i64,
    pub kind: ActivityKind,
    pub status: ActivityStatus,
    pub name: String,
    pub source: String,
    /// The new folder, or the new name after renaming.
    pub destination: Option<String>,
    /// Milliseconds since 1970.
    #[cfg_attr(test, ts(type = "number"))]
    pub at: i64,
}

impl From<sorty_core::Activity> for ActivityEntry {
    fn from(activity: sorty_core::Activity) -> Self {
        use sorty_core::{ActivityKind as Kind, ActivityStatus as Status};
        let destination = activity.destination.as_deref();
        let new_name = destination.and_then(Path::file_name).map(display_name);
        Self {
            id: activity.id,
            kind: match activity.kind {
                Kind::Move => ActivityKind::Move,
                Kind::Rename => ActivityKind::Rename,
                Kind::Trash => ActivityKind::Trash,
            },
            status: match activity.status {
                Status::Done => ActivityStatus::Done,
                Status::Undone => ActivityStatus::Undone,
                Status::Failed => ActivityStatus::Failed,
                Status::Unclear => ActivityStatus::Unclear,
            },
            name: activity
                .source
                .file_name()
                .map(display_name)
                .unwrap_or_default(),
            source: activity
                .source
                .parent()
                .map(display_path)
                .unwrap_or_default(),
            destination: match activity.kind {
                Kind::Rename => new_name,
                _ => destination.and_then(Path::parent).map(display_path),
            },
            at: activity.at,
        }
    }
}

#[derive(Clone, Debug, Serialize)]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub struct DuplicateGroup {
    /// Identical files, oldest first.
    pub files: Vec<ReviewFile>,
    /// Space taken by all but one of them.
    #[cfg_attr(test, ts(type = "number"))]
    pub wasted: u64,
}

/// Sent as the `duplicates` event.
#[derive(Clone, Copy, Debug, Serialize)]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub struct DuplicateProgress {
    #[cfg_attr(test, ts(type = "number"))]
    pub done: u64,
    #[cfg_attr(test, ts(type = "number"))]
    pub total: u64,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub struct RuleInput {
    pub name: String,
    pub enabled: bool,
    #[cfg_attr(test, ts(type = "number | null"))]
    pub folder_id: Option<i64>,
    pub extensions: Vec<String>,
    pub name_contains: String,
    #[cfg_attr(test, ts(type = "number"))]
    pub min_size: u64,
    pub min_age_days: u32,
    #[cfg_attr(test, ts(type = "number"))]
    pub destination_id: i64,
}

impl From<RuleInput> for RuleDraft {
    fn from(rule: RuleInput) -> Self {
        Self {
            name: rule.name,
            enabled: rule.enabled,
            folder_id: rule.folder_id,
            extensions: rule.extensions,
            name_contains: rule.name_contains,
            min_size: rule.min_size,
            min_age_days: rule.min_age_days,
            destination_id: rule.destination_id,
        }
    }
}

#[derive(Clone, Debug, Serialize)]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub struct Rule {
    #[cfg_attr(test, ts(type = "number"))]
    pub id: i64,
    pub rule: RuleInput,
    pub destination: Destination,
}

impl From<sorty_core::Rule> for Rule {
    fn from(rule: sorty_core::Rule) -> Self {
        let draft = rule.draft;
        Self {
            id: rule.id,
            destination: sorty_core::Destination {
                id: draft.destination_id,
                path: rule.destination,
            }
            .into(),
            rule: RuleInput {
                name: draft.name,
                enabled: draft.enabled,
                folder_id: draft.folder_id,
                extensions: draft.extensions,
                name_contains: draft.name_contains,
                min_size: draft.min_size,
                min_age_days: draft.min_age_days,
                destination_id: draft.destination_id,
            },
        }
    }
}

/// What the rules would do. Applying it does exactly this.
#[derive(Clone, Debug, Serialize)]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub struct RulePlan {
    #[cfg_attr(test, ts(type = "number"))]
    pub id: i64,
    pub summary: Summary,
    pub moves: Vec<PlannedMove>,
}

#[derive(Clone, Debug, Serialize)]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub struct PlannedMove {
    #[cfg_attr(test, ts(type = "number"))]
    pub id: i64,
    pub name: String,
    pub source: String,
    pub destination: String,
}

impl From<sorty_core::Plan> for RulePlan {
    fn from(plan: sorty_core::Plan) -> Self {
        let summary = plan.summary().into();
        let moves = plan.moves.into_iter().map(|planned| PlannedMove {
            id: planned.file.id,
            name: planned
                .file
                .path
                .file_name()
                .map(display_name)
                .unwrap_or_default(),
            source: planned
                .file
                .path
                .parent()
                .map(display_path)
                .unwrap_or_default(),
            destination: display_path(&planned.destination),
        });
        Self {
            id: plan.id,
            summary,
            moves: moves.collect(),
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub enum ReviewOrder {
    Newest,
    Oldest,
    Largest,
    Smallest,
    Name,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub enum ReviewGroup {
    None,
    Folder,
    Kind,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub struct EngineSettings {
    pub order: ReviewOrder,
    pub group: ReviewGroup,
    pub include_hidden: bool,
}

impl From<Settings> for EngineSettings {
    fn from(settings: Settings) -> Self {
        use sorty_core::{ReviewGroup as Group, ReviewOrder as Order};
        Self {
            order: match settings.order {
                Order::Newest => ReviewOrder::Newest,
                Order::Oldest => ReviewOrder::Oldest,
                Order::Largest => ReviewOrder::Largest,
                Order::Smallest => ReviewOrder::Smallest,
                Order::Name => ReviewOrder::Name,
            },
            group: match settings.group {
                Group::None => ReviewGroup::None,
                Group::Folder => ReviewGroup::Folder,
                Group::Kind => ReviewGroup::Kind,
            },
            include_hidden: settings.include_hidden,
        }
    }
}

impl From<EngineSettings> for Settings {
    fn from(settings: EngineSettings) -> Self {
        use sorty_core::{ReviewGroup as Group, ReviewOrder as Order};
        Self {
            order: match settings.order {
                ReviewOrder::Newest => Order::Newest,
                ReviewOrder::Oldest => Order::Oldest,
                ReviewOrder::Largest => Order::Largest,
                ReviewOrder::Smallest => Order::Smallest,
                ReviewOrder::Name => Order::Name,
            },
            group: match settings.group {
                ReviewGroup::None => Group::None,
                ReviewGroup::Folder => Group::Folder,
                ReviewGroup::Kind => Group::Kind,
            },
            include_hidden: settings.include_hidden,
        }
    }
}

/// Why a command failed. The interface decides how to word it.
#[derive(Clone, Debug, Serialize)]
#[serde(tag = "code", rename_all = "snake_case")]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub enum AppError {
    FolderUnavailable,
    WholeDrive,
    SystemFolder,
    /// The user's home folder. `folder_add_confirmed` adds it after all.
    HomeFolder,
    AlreadyAdded {
        name: String,
    },
    ContainsAdded {
        name: String,
    },
    /// `suggestion` is a free name.
    NameTaken {
        suggestion: String,
    },
    /// It was changed after it was shown. It's shown again as it is now.
    FileChanged,
    FileMissing,
    InUse,
    AccessDenied,
    AlreadyThere,
    NoRecycleBin,
    RecycleBinOff,
    TooLargeForRecycleBin,
    CannotRecycle,
    NotEnoughSpace,
    TooLargeForDrive,
    CopyMismatch,
    UndoNameTaken,
    UndoNotInRecycleBin,
    UndoFileMoved,
    UndoFolderMissing,
    LastCopy,
    PlanExpired,
    NothingToUndo,
    InvalidName {
        problem: InvalidName,
    },
    /// Opening it would run it. `file_open` does so once confirmed.
    IsProgram,
    /// Nothing the user can act on. The detail is for a bug report.
    Internal {
        detail: String,
    },
}

impl AppError {
    /// `name` looks up a folder that is already added.
    pub fn new(error: &Error, name: impl Fn(i64) -> String) -> Self {
        match error {
            Error::FolderUnavailable | Error::FolderRefused(FolderRefusal::NotAFolder) => {
                Self::FolderUnavailable
            }
            Error::FolderRefused(FolderRefusal::WholeDrive) => Self::WholeDrive,
            Error::FolderRefused(FolderRefusal::SystemFolder) => Self::SystemFolder,
            Error::FolderRefused(FolderRefusal::NeedsConfirmation) => Self::HomeFolder,
            Error::FolderRefused(FolderRefusal::CoveredBy(id)) => {
                Self::AlreadyAdded { name: name(*id) }
            }
            Error::FolderRefused(FolderRefusal::Contains(id)) => {
                Self::ContainsAdded { name: name(*id) }
            }
            Error::NameTaken { suggestion } => Self::NameTaken {
                suggestion: suggestion.clone(),
            },
            Error::FileChanged => Self::FileChanged,
            Error::FileMissing => Self::FileMissing,
            Error::InUse | Error::CannotRecycle(RecycleError::InUse) => Self::InUse,
            Error::AccessDenied | Error::CannotRecycle(RecycleError::AccessDenied) => {
                Self::AccessDenied
            }
            Error::AlreadyThere => Self::AlreadyThere,
            Error::CannotRecycle(RecycleError::NoRecycleBin) => Self::NoRecycleBin,
            Error::CannotRecycle(RecycleError::TurnedOff) => Self::RecycleBinOff,
            Error::CannotRecycle(RecycleError::TooLarge) => Self::TooLargeForRecycleBin,
            Error::CannotRecycle(_) => Self::CannotRecycle,
            Error::NotEnoughSpace { .. } => Self::NotEnoughSpace,
            Error::TooLargeForDrive => Self::TooLargeForDrive,
            Error::CopyMismatch => Self::CopyMismatch,
            Error::CannotUndo(UndoFailure::NameTaken) => Self::UndoNameTaken,
            Error::CannotUndo(UndoFailure::NotInRecycleBin) => Self::UndoNotInRecycleBin,
            Error::CannotUndo(UndoFailure::FileMoved) => Self::UndoFileMoved,
            Error::CannotUndo(UndoFailure::OriginalFolderMissing) => Self::UndoFolderMissing,
            Error::LastCopy => Self::LastCopy,
            Error::PlanExpired => Self::PlanExpired,
            Error::NothingToUndo => Self::NothingToUndo,
            Error::InvalidName(problem) => Self::InvalidName {
                problem: (*problem).into(),
            },
            other => Self::Internal {
                detail: other.to_string(),
            },
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
#[cfg_attr(
    test,
    derive(ts_rs::TS),
    ts(export, export_to = "../../src/ipc/generated/")
)]
pub enum InvalidName {
    Empty,
    Character { character: String },
    Reserved,
    Ending,
    TooLong,
}

impl From<NameProblem> for InvalidName {
    fn from(problem: NameProblem) -> Self {
        match problem {
            NameProblem::Empty => Self::Empty,
            NameProblem::Character(character) => Self::Character {
                character: character.to_string(),
            },
            NameProblem::Reserved => Self::Reserved,
            NameProblem::Ending => Self::Ending,
            NameProblem::TooLong => Self::TooLong,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn paths_are_shown_the_way_windows_shows_them() {
        assert_eq!(display_path(Path::new(r"\\?\C:\a\b")), r"C:\a\b");
        assert_eq!(
            display_path(Path::new(r"\\?\UNC\nas\photos")),
            r"\\nas\photos"
        );
    }

    #[test]
    fn subfolder_keys_survive_the_round_trip() {
        let path = Path::new(r"a\größe");
        assert_eq!(path_from_key(&key_of(path)), path);
        assert_eq!(path_from_key("not hex"), Path::new(""));
    }

    #[test]
    fn converts_dates() {
        assert_eq!(to_milliseconds(133_801_632_000_000_000), 1_735_689_600_000);
        assert_eq!(
            from_milliseconds(1_735_689_600_000),
            133_801_632_000_000_000
        );
        assert_eq!(from_milliseconds(i64::MIN / 2), 0);
    }
}
