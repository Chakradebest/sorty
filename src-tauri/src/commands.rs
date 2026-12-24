//! The commands the interface can call. `build.rs` and `capabilities/main.json`
//! must list each one.

use std::path::{Path, PathBuf};

use serde::Deserialize;
use sorty_core::{Decision, Error, FileState, ItemResult, QueueRequest, check_name};
use sorty_platform::shell;
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

use crate::contract::{
    ActivityEntry, AppError, BatchResult, Destination, DuplicateGroup, DuplicateProgress,
    EngineSettings, FailedFile, FileGroup, FilePage, FileQuery, FileType, Folder, FolderSizeEvent,
    InvalidName, ListOrder, LiveGlassLook, Recovery, ReviewFile, ReviewQueue, Rule, RuleInput,
    RulePlan, Subfolder, Summary, TextPreview, WallpaperView, path_from_key,
};
use crate::icon;
use crate::preview::read_text;
use crate::state::{AppState, scan_all, start_scan};
use crate::window;

type Result<T> = std::result::Result<T, AppError>;

#[tauri::command]
pub async fn folders_list(app: AppHandle) -> Result<Vec<Folder>> {
    run(app, |state| {
        Ok(state
            .engine
            .folders()?
            .into_iter()
            .map(Folder::from)
            .collect())
    })
    .await
}

/// Opens the folder picker and adds the choice. `None` if the user cancelled.
#[tauri::command]
pub async fn folder_add(app: AppHandle, window: WebviewWindow) -> Result<Option<Folder>> {
    let picked = pick_folder(&app, window, "Choose a folder to review").await;
    match picked {
        Some(path) => add(app, path, false).await.map(Some),
        None => Ok(None),
    }
}

/// Adds the home folder that `folder_add` asked about.
#[tauri::command]
pub async fn folder_add_confirmed(app: AppHandle) -> Result<Option<Folder>> {
    let path = app
        .state::<AppState>()
        .unconfirmed
        .lock()
        .ok()
        .and_then(|mut path| path.take());
    match path {
        Some(path) => add(app, path, true).await.map(Some),
        None => Ok(None),
    }
}

#[tauri::command]
pub async fn folder_remove(app: AppHandle, id: i64) -> Result<()> {
    run(app, move |state| {
        state.cancel_scan(id);
        state.engine.remove_folder(id)
    })
    .await
}

#[tauri::command]
pub async fn folder_rescan(app: AppHandle, id: i64) -> Result<()> {
    start_scan(&app, id);
    Ok(())
}

async fn add(app: AppHandle, path: PathBuf, confirmed: bool) -> Result<Folder> {
    let folder = run(app.clone(), move |state| {
        let result = state.engine.add_folder(&path, true, confirmed);
        remember_if_unconfirmed(state, &path, &result);
        result
    })
    .await?;
    start_scan(&app, folder.id);
    Ok(folder.into())
}

fn remember_if_unconfirmed<T>(state: &AppState, path: &Path, result: &sorty_core::Result<T>) {
    use sorty_core::FolderRefusal::NeedsConfirmation;
    if let Err(Error::FolderRefused(NeedsConfirmation)) = result
        && let Ok(mut unconfirmed) = state.unconfirmed.lock()
    {
        *unconfirmed = Some(path.to_path_buf());
    }
}

/// Runs engine work on a thread that may block.
async fn run<T: Send + 'static>(
    app: AppHandle,
    work: impl FnOnce(&AppState) -> sorty_core::Result<T> + Send + 'static,
) -> Result<T> {
    let task = tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        work(&state).map_err(|error| {
            AppError::new(&error, |id| {
                state
                    .engine
                    .folder(id)
                    .map_or_else(|_| String::new(), |folder| Folder::from(folder).name)
            })
        })
    });
    task.await.unwrap_or_else(|error| {
        Err(AppError::Internal {
            detail: error.to_string(),
        })
    })
}

/// How many files the interface holds: the current one and two loading ahead.
const QUEUE_LENGTH: u32 = 3;
const RECENT_DESTINATIONS: usize = 9;

#[tauri::command]
pub async fn review_queue(
    app: AppHandle,
    query: FileQuery,
    later: bool,
    skipped: Vec<i64>,
    first: Option<i64>,
) -> Result<ReviewQueue> {
    run(app, move |state| {
        let queue = state.engine.queue(&QueueRequest {
            filter: query.into(),
            state: if later {
                FileState::Later
            } else {
                FileState::Pending
            },
            skipped,
            first,
            limit: QUEUE_LENGTH,
        })?;
        Ok(ReviewQueue {
            files: queue.files.into_iter().map(ReviewFile::from).collect(),
            remaining: queue.remaining,
        })
    })
    .await
}

/// These return the operation's id, so the interface can tell which it was.
#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Choice {
    Keep,
    Later,
}

#[tauri::command]
pub async fn file_decide(app: AppHandle, id: i64, choice: Choice) -> Result<i64> {
    let decision = match choice {
        Choice::Keep => Decision::Keep,
        Choice::Later => Decision::Later,
    };
    run(app, move |state| state.engine.decide(id, decision)).await
}

#[tauri::command]
pub async fn file_move(
    app: AppHandle,
    id: i64,
    destination: i64,
    name: Option<String>,
) -> Result<i64> {
    run(app, move |state| {
        state
            .engine
            .move_to_destination(id, destination, name.as_deref())
    })
    .await
}

#[tauri::command]
pub async fn file_rename(app: AppHandle, id: i64, name: String) -> Result<i64> {
    run(app, move |state| state.engine.rename(id, &name)).await
}

#[tauri::command]
pub async fn file_trash(app: AppHandle, id: i64) -> Result<i64> {
    run(app, move |state| state.engine.trash(id)).await
}

/// Reverses the last action. Returns the file it was about.
#[tauri::command]
pub async fn undo(app: AppHandle) -> Result<Option<i64>> {
    run(app, |state| {
        let undone = state.engine.undo()?;
        undone
            .last()
            .map_or(Ok(None), |id| state.engine.file_of(*id))
    })
    .await
}

#[tauri::command]
pub async fn redo(app: AppHandle) -> Result<Option<i64>> {
    run(app, |state| {
        let done = state.engine.redo()?;
        done.last().map_or(Ok(None), |id| state.engine.file_of(*id))
    })
    .await
}

/// Checks a name while it's being typed.
#[tauri::command]
pub fn name_check(name: &str) -> Option<InvalidName> {
    check_name(name).err().map(InvalidName::from)
}

#[tauri::command]
pub async fn destinations_recent(app: AppHandle) -> Result<Vec<Destination>> {
    run(app, |state| {
        let recent = state.engine.destinations(RECENT_DESTINATIONS)?;
        Ok(recent.into_iter().map(Destination::from).collect())
    })
    .await
}

/// Opens the folder picker for a destination. `None` if the user cancelled.
#[tauri::command]
pub async fn destination_pick(
    app: AppHandle,
    window: WebviewWindow,
) -> Result<Option<Destination>> {
    match pick_folder(&app, window, "Choose where to move the file").await {
        Some(path) => run(app, move |state| state.engine.add_destination(&path))
            .await
            .map(|folder| Some(folder.into())),
        None => Ok(None),
    }
}

/// Opens a file in its default app. Programs need `confirmed`.
#[tauri::command]
pub async fn file_open(app: AppHandle, id: i64, confirmed: bool) -> Result<()> {
    let file = run(app, move |state| state.engine.file(id)).await?;
    if !confirmed && shell::is_program(&file.path) {
        return Err(AppError::IsProgram);
    }
    in_shell(move || shell::open(&file.path)).await
}

/// Shows a file in File Explorer.
#[tauri::command]
pub async fn file_reveal(app: AppHandle, id: i64) -> Result<()> {
    let file = run(app, move |state| state.engine.file(id)).await?;
    in_shell(move || shell::reveal(&file.path)).await
}

/// `None` if the file isn't text after all.
#[tauri::command]
pub async fn text_preview(app: AppHandle, id: i64, download: bool) -> Result<Option<TextPreview>> {
    run(app, move |state| {
        let (_, file) = state.engine.open_for_preview(id, download)?;
        Ok(read_text(file)?)
    })
    .await
}

/// What the last crash left behind. Empty after the first call.
#[tauri::command]
pub fn recovery_report(state: State<'_, AppState>) -> Recovery {
    state.take_recovery()
}

/// Rows per request while scrolling through a list.
const PAGE: u32 = 100;
const ACTIVITY_PAGE: u32 = 100;
const DUPLICATES_EVENT: &str = "duplicates";
const FOLDER_SIZE_EVENT: &str = "folder-size";

#[tauri::command]
pub async fn files_page(
    app: AppHandle,
    query: FileQuery,
    order: ListOrder,
    offset: u32,
) -> Result<FilePage> {
    run(app, move |state| {
        let page = state.engine.page(&order.request(query, offset, PAGE))?;
        Ok(FilePage {
            files: page.files.into_iter().map(ReviewFile::from).collect(),
            total: page.total,
            bytes: page.bytes,
        })
    })
    .await
}

/// The groups of the whole list, in its order. None without grouping.
#[tauri::command]
pub async fn files_groups(
    app: AppHandle,
    query: FileQuery,
    order: ListOrder,
) -> Result<Vec<FileGroup>> {
    run(app, move |state| {
        let in_one_folder = query.folder_id.is_some();
        let groups = state.engine.groups(&order.request(query, 0, 0))?;
        Ok(groups
            .into_iter()
            .map(|group| FileGroup::new(group, in_one_folder))
            .collect())
    })
    .await
}

/// Every matching file, for "select all".
#[tauri::command]
pub async fn files_ids(app: AppHandle, query: FileQuery) -> Result<Vec<i64>> {
    run(app, move |state| state.engine.all_ids(&query.into())).await
}

#[tauri::command]
pub async fn subfolders(app: AppHandle, folder_id: i64, within: String) -> Result<Vec<Subfolder>> {
    run(app, move |state| {
        let found = state
            .engine
            .subfolders(folder_id, &path_from_key(&within))?;
        Ok(found.into_iter().map(Subfolder::from).collect())
    })
    .await
}

/// Measures the folders in one, and sends each size as an event as soon as it's known.
/// Asking again, or about another folder, stops it.
#[tauri::command]
pub async fn folder_sizes(app: AppHandle, folder_id: i64, within: String) -> Result<()> {
    let sender = app.clone();
    run(app, move |state| {
        let cancel = state.new_measurement();
        let within = path_from_key(&within);
        let send = |path: PathBuf, size| {
            let event = FolderSizeEvent::new(folder_id, &path, size);
            let _ = sender.emit_to(window::MAIN, FOLDER_SIZE_EVENT, event);
        };
        match state
            .engine
            .measure_subfolders(folder_id, &within, &cancel, send)
        {
            // Nobody is waiting for the answer any more.
            Err(sorty_core::Error::Cancelled) => Ok(()),
            result => result,
        }
    })
    .await
}

#[tauri::command]
pub fn folder_sizes_stop(state: State<'_, AppState>) {
    state.new_measurement();
}

#[tauri::command]
pub async fn file_types(app: AppHandle, folder_id: Option<i64>) -> Result<Vec<FileType>> {
    run(app, move |state| {
        let found = state.engine.extensions(folder_id)?;
        Ok(found
            .into_iter()
            .map(|found| FileType {
                extension: found.extension,
                files: found.files,
            })
            .collect())
    })
    .await
}

#[tauri::command]
pub async fn files_summary(app: AppHandle, ids: Vec<i64>) -> Result<Summary> {
    run(app, move |state| Ok(state.engine.summarize(&ids)?.into())).await
}

/// `confirmed` is the summary the user agreed to.
#[tauri::command]
pub async fn files_trash(app: AppHandle, ids: Vec<i64>, confirmed: Summary) -> Result<BatchResult> {
    batch(app, move |state| {
        state.engine.trash_many(&ids, Some(confirmed.into()))
    })
    .await
}

#[tauri::command]
pub async fn files_move(
    app: AppHandle,
    ids: Vec<i64>,
    destination: i64,
    confirmed: Summary,
) -> Result<BatchResult> {
    batch(app, move |state| {
        state
            .engine
            .move_many_to_destination(&ids, destination, Some(confirmed.into()))
    })
    .await
}

#[tauri::command]
pub async fn activity_page(app: AppHandle, before: Option<i64>) -> Result<Vec<ActivityEntry>> {
    run(app, move |state| {
        let list = state.engine.activity(before, ACTIVITY_PAGE)?;
        Ok(list.into_iter().map(ActivityEntry::from).collect())
    })
    .await
}

#[tauri::command]
pub async fn activity_undo(app: AppHandle, id: i64) -> Result<()> {
    run(app, move |state| state.engine.undo_operation(id)).await
}

/// Compares files, sending `duplicates` events on the way. Starting again, or
/// `duplicates_cancel`, stops a search that is running.
#[tauri::command]
pub async fn duplicates_find(app: AppHandle) -> Result<Vec<DuplicateGroup>> {
    let sender = app.clone();
    run(app, move |state| {
        let cancel = state.new_search();
        let mut last = std::time::Instant::now();
        let groups = state.engine.duplicates(&cancel, |done, total| {
            // Often enough to look alive, and not once per file.
            if last.elapsed().as_millis() >= 100 {
                last = std::time::Instant::now();
                let progress = DuplicateProgress { done, total };
                let _ = sender.emit_to(window::MAIN, DUPLICATES_EVENT, progress);
            }
        })?;
        Ok(groups
            .into_iter()
            .map(|group| DuplicateGroup {
                wasted: group.wasted(),
                files: group.files.into_iter().map(ReviewFile::from).collect(),
            })
            .collect())
    })
    .await
}

#[tauri::command]
pub fn duplicates_cancel(state: State<'_, AppState>) {
    state.cancel_search();
}

/// Keeps every file that has no identical copy outside of `ids`.
#[tauri::command]
pub async fn duplicates_trash(
    app: AppHandle,
    ids: Vec<i64>,
    confirmed: Summary,
) -> Result<BatchResult> {
    batch(app, move |state| {
        state.engine.trash_duplicates(&ids, Some(confirmed.into()))
    })
    .await
}

#[tauri::command]
pub async fn rules_list(app: AppHandle) -> Result<Vec<Rule>> {
    run(app, |state| {
        Ok(state.engine.rules()?.into_iter().map(Rule::from).collect())
    })
    .await
}

#[tauri::command]
pub async fn rule_save(app: AppHandle, id: Option<i64>, rule: RuleInput) -> Result<i64> {
    run(app, move |state| state.engine.save_rule(id, &rule.into())).await
}

#[tauri::command]
pub async fn rule_delete(app: AppHandle, id: i64) -> Result<()> {
    run(app, move |state| state.engine.delete_rule(id)).await
}

#[tauri::command]
pub async fn rules_plan(app: AppHandle) -> Result<RulePlan> {
    run(app, |state| Ok(state.engine.plan_rules()?.into())).await
}

/// Only for the plan that was shown last.
#[tauri::command]
pub async fn rules_apply(app: AppHandle, plan: i64) -> Result<BatchResult> {
    batch(app, move |state| state.engine.apply_plan(plan)).await
}

/// What the interface may keep, and how much of it. See src/lib/memory.ts.
const MEMORY_KEYS: [&str; 3] = ["sorty.appearance", "sorty.habits", "sorty.best-run"];
const LARGEST_MEMORY: usize = 1024 * 1024;

#[tauri::command]
pub async fn memory_save(app: AppHandle, key: String, value: String) -> Result<()> {
    if !MEMORY_KEYS.contains(&key.as_str()) || value.len() > LARGEST_MEMORY {
        return Err(AppError::Internal {
            detail: "this can't be kept".into(),
        });
    }
    run(app, move |state| {
        state.engine.remember_for_interface(&key, &value)
    })
    .await
}

#[tauri::command]
pub async fn settings_get(app: AppHandle) -> Result<EngineSettings> {
    run(app, |state| Ok(state.engine.settings()?.into())).await
}

#[tauri::command]
pub async fn settings_set(app: AppHandle, settings: EngineSettings) -> Result<()> {
    let hidden_changed = run(app.clone(), move |state| {
        let before = state.engine.settings()?;
        state.engine.set_settings(settings.into())?;
        Ok(before.include_hidden != settings.include_hidden)
    })
    .await?;
    if hidden_changed {
        scan_all(&app);
    }
    Ok(())
}

#[tauri::command]
pub async fn folder_set_subfolders(app: AppHandle, id: i64, include: bool) -> Result<()> {
    run(app.clone(), move |state| {
        state.engine.set_include_subfolders(id, include)
    })
    .await?;
    start_scan(&app, id);
    Ok(())
}

/// Shows what is behind the window through glass, or stops with null. False where that
/// isn't possible.
#[tauri::command]
pub async fn live_glass(
    app: AppHandle,
    window: WebviewWindow,
    look: Option<LiveGlassLook>,
) -> bool {
    #[cfg(windows)]
    {
        let Ok(handle) = window.hwnd() else {
            return false;
        };
        let handle = handle.0 as isize;
        let show = move || app.state::<AppState>().show_live_glass(handle, look);
        tauri::async_runtime::spawn_blocking(show)
            .await
            .unwrap_or(false)
    }
    #[cfg(not(windows))]
    {
        let _ = (app, window, look);
        false
    }
}

/// The wallpaper behind the window, or null where there is none to show.
#[tauri::command]
pub async fn wallpaper_get(app: AppHandle, window: WebviewWindow) -> Option<WallpaperView> {
    #[cfg(windows)]
    {
        use sorty_platform::Fit;
        let handle = window.hwnd().ok()?.0 as isize;
        let found =
            tauri::async_runtime::spawn_blocking(move || sorty_platform::wallpaper_behind(handle));
        let found = found.await.ok()??;
        let [x, y, width, height] = found.area;
        let [red, green, blue] = found.color;
        let fit = match found.fit {
            Fit::Fill => "fill",
            Fit::Fit => "fit",
            Fit::Stretch => "stretch",
            Fit::Center => "center",
            Fit::Tile => "tile",
        };
        Some(WallpaperView {
            version: app.state::<AppState>().show_wallpaper(found.path)?,
            x,
            y,
            width,
            height,
            fit,
            color: format!("rgb({red} {green} {blue})"),
        })
    }
    #[cfg(not(windows))]
    {
        let _ = (app, window);
        None
    }
}

#[tauri::command]
pub async fn icon_get(app: AppHandle) -> Result<String> {
    run(app, |state| {
        let chosen = state.engine.stored(icon::SETTING)?;
        Ok(chosen
            .filter(|name| icon::exists(name))
            .unwrap_or_else(|| icon::DEFAULT.to_owned()))
    })
    .await
}

/// Changes the icon of the window and its taskbar button, now and at every start.
#[tauri::command]
pub async fn icon_set(app: AppHandle, window: WebviewWindow, name: String) -> Result<()> {
    if !icon::exists(&name) {
        return Ok(());
    }
    icon::show(&window, &name);
    #[cfg(windows)]
    {
        let (app, name) = (app.clone(), name.clone());
        std::thread::spawn(move || icon::show_on_shortcuts(&app, &name));
    }
    run(app, move |state| {
        state.engine.store_value(icon::SETTING, &name)
    })
    .await
}

/// Forgets everything Sorty stored. The user's files stay as they are.
#[tauri::command]
pub async fn data_clear(app: AppHandle) -> Result<()> {
    run(app, |state| {
        state.cancel_all();
        state.engine.forget_everything()
    })
    .await
}

async fn batch(
    app: AppHandle,
    work: impl FnOnce(&AppState) -> sorty_core::Result<Vec<ItemResult>> + Send + 'static,
) -> Result<BatchResult> {
    run(app, move |state| {
        let (mut done, mut failed) = (Vec::new(), Vec::new());
        for (id, result) in work(state)? {
            match result {
                Ok(operation) => done.push(operation),
                Err(error) => failed.push(FailedFile {
                    name: state
                        .engine
                        .file(id)
                        .map(|file| ReviewFile::from(file).name)
                        .unwrap_or_default(),
                    error: AppError::new(&error, |_| String::new()),
                }),
            }
        }
        Ok(BatchResult { done, failed })
    })
    .await
}

async fn in_shell(work: impl FnOnce() -> std::io::Result<()> + Send + 'static) -> Result<()> {
    let result = tauri::async_runtime::spawn_blocking(work).await;
    result
        .unwrap_or_else(|error| Err(std::io::Error::other(error)))
        .map_err(|error| AppError::new(&Error::from(error), |_| String::new()))
}

async fn pick_folder(
    app: &AppHandle,
    window: WebviewWindow,
    title: &'static str,
) -> Option<PathBuf> {
    let app = app.clone();
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_parent(&window)
            .set_title(title)
            .blocking_pick_folder()
    });
    picked
        .await
        .ok()
        .flatten()
        .and_then(|folder| folder.into_path().ok())
}
