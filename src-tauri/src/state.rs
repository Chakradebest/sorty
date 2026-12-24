//! The engine, and the scans running on it.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};

use sorty_core::{Engine, RecoveryReport};
use tauri::{AppHandle, Emitter, Manager};

#[cfg(windows)]
use crate::contract::LiveGlassLook;
use crate::contract::{Recovery, ScanEvent};
use crate::window;

const SCAN_EVENT: &str = "scan";
/// Switching back and forth between windows shouldn't scan every time.
const RESCAN_AFTER: Duration = Duration::from_secs(10);

pub struct AppState {
    pub engine: Engine,
    /// Cancel flags of the running scans, by folder.
    scans: Mutex<HashMap<i64, Arc<AtomicBool>>>,
    last_refresh: Mutex<Instant>,
    /// A home folder the user picked and hasn't confirmed yet. Kept here so the
    /// interface never handles paths.
    pub unconfirmed: Mutex<Option<PathBuf>>,
    /// The desktop's picture, for the glass behind the interface.
    pub wallpaper: Mutex<Option<PathBuf>>,
    #[cfg(windows)]
    live_glass: Mutex<Option<sorty_platform::LiveGlass>>,
    /// Cancel flag of the search for duplicates.
    search: Mutex<Arc<AtomicBool>>,
    /// The same for measuring folders.
    measurement: Mutex<Arc<AtomicBool>>,
    recovery: Mutex<Recovery>,
}

fn renew(running: &Mutex<Arc<AtomicBool>>) -> Arc<AtomicBool> {
    let mut cancel = running.lock().unwrap_or_else(PoisonError::into_inner);
    cancel.store(true, Ordering::Relaxed);
    *cancel = Arc::default();
    Arc::clone(&cancel)
}

impl AppState {
    pub fn new(engine: Engine, report: &RecoveryReport) -> Self {
        let unclear = report
            .unclear
            .iter()
            .filter_map(|id| engine.interrupted(*id).ok());
        let recovery = Recovery {
            resolved: report.completed.len() + report.reverted.len(),
            unclear: unclear.map(Into::into).collect(),
        };
        Self {
            recovery: Mutex::new(recovery),
            engine,
            scans: Mutex::default(),
            last_refresh: Mutex::new(Instant::now()),
            unconfirmed: Mutex::default(),
            wallpaper: Mutex::default(),
            #[cfg(windows)]
            live_glass: Mutex::default(),
            search: Mutex::default(),
            measurement: Mutex::default(),
        }
    }

    fn scans(&self) -> MutexGuard<'_, HashMap<i64, Arc<AtomicBool>>> {
        self.scans.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Stops a search that is still running, and returns the new one's flag.
    /// Starts, changes or stops the glass behind the interface. False if it can't.
    #[cfg(windows)]
    pub fn show_live_glass(&self, window: isize, look: Option<LiveGlassLook>) -> bool {
        let mut glass = self
            .live_glass
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        let Some(look) = look else {
            *glass = None;
            return true;
        };
        let mut panes = [sorty_platform::LivePane::default(); _];
        for (pane, given) in panes.iter_mut().zip(&look.panes) {
            *pane = sorty_platform::LivePane {
                area: given.area,
                radius: given.radius,
                frost: given.frost,
                edge: given.edge,
                reach: given.reach,
            };
        }
        let look = sorty_platform::LiveLook {
            panes,
            frost: look.frost,
            reach: look.reach,
            edge: look.edge,
            split: look.split,
            splay: look.splay,
        };
        if let Some(glass) = &*glass {
            glass.set_look(look);
            return true;
        }
        match sorty_platform::LiveGlass::start(window, look) {
            Ok(started) => *glass = Some(started),
            Err(error) => eprintln!("Live glass is unavailable: {error}"),
        }
        glass.is_some()
    }

    /// Lets the interface load this picture. Returns a number that changes with it.
    #[cfg(windows)]
    pub fn show_wallpaper(&self, path: PathBuf) -> Option<u32> {
        use std::hash::{DefaultHasher, Hash, Hasher};
        let changed = std::fs::metadata(&path).ok()?.modified().ok();
        let mut version = DefaultHasher::new();
        (&path, changed).hash(&mut version);
        *self
            .wallpaper
            .lock()
            .unwrap_or_else(PoisonError::into_inner) = Some(path);
        Some(version.finish() as u32)
    }

    /// Stops the search that is running, for another one or none.
    pub fn new_search(&self) -> Arc<AtomicBool> {
        renew(&self.search)
    }

    /// The same for measuring folders.
    pub fn new_measurement(&self) -> Arc<AtomicBool> {
        renew(&self.measurement)
    }

    pub fn cancel_search(&self) {
        let _ = self.new_search();
    }

    pub fn cancel_all(&self) {
        self.cancel_search();
        self.new_measurement();
        for cancel in self.scans().values() {
            cancel.store(true, Ordering::Relaxed);
        }
    }

    pub fn take_recovery(&self) -> Recovery {
        std::mem::take(&mut *self.recovery.lock().unwrap_or_else(PoisonError::into_inner))
    }

    pub fn cancel_scan(&self, folder_id: i64) {
        if let Some(cancel) = self.scans().get(&folder_id) {
            cancel.store(true, Ordering::Relaxed);
        }
    }
}

/// Starts a scan in the background unless one is running for this folder.
pub fn start_scan(app: &AppHandle, folder_id: i64) {
    let cancel = Arc::new(AtomicBool::new(false));
    {
        let state = app.state::<AppState>();
        let mut scans = state.scans();
        if scans.contains_key(&folder_id) {
            return;
        }
        scans.insert(folder_id, Arc::clone(&cancel));
    }
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let send = |files, running| {
            let event = ScanEvent {
                folder_id,
                files,
                running,
            };
            let _ = app.emit_to(window::MAIN, SCAN_EVENT, event);
        };
        send(0, true);
        let result = state
            .engine
            .scan(folder_id, &cancel, |files| send(files, true));
        state.scans().remove(&folder_id);
        // An unavailable folder is recorded in the index, and the interface
        // reloads the list when a scan ends.
        send(result.map_or(0, |summary| summary.files), false);
    });
}

pub fn scan_all(app: &AppHandle) {
    let state = app.state::<AppState>();
    if let Ok(folders) = state.engine.folders() {
        for folder in folders {
            start_scan(app, folder.id);
        }
    }
}

/// Catches up with changes made while another window was in front.
pub fn window_focused(app: &AppHandle) {
    let state = app.state::<AppState>();
    let mut last = state
        .last_refresh
        .lock()
        .unwrap_or_else(PoisonError::into_inner);
    if last.elapsed() < RESCAN_AFTER {
        return;
    }
    *last = Instant::now();
    drop(last);
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || scan_all(&app));
}
