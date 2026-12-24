#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod contract;
mod icon;
mod preview;
mod state;
mod window;

use std::path::PathBuf;

use sorty_core::{Engine, Options};
use tauri::{App, Manager, WindowEvent};

use crate::state::AppState;

fn main() {
    let mut builder = tauri::Builder::default();
    if own_data().is_none() {
        // Must be the first plugin, so a second launch exits before doing anything else.
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(main) = app.get_webview_window(window::MAIN) {
                window::bring_to_front(&main);
            }
        }));
    }
    let result = builder
        .plugin(tauri_plugin_dialog::init())
        .register_asynchronous_uri_scheme_protocol(preview::SCHEME, preview::serve)
        .invoke_handler(tauri::generate_handler![
            commands::activity_page,
            commands::activity_undo,
            commands::data_clear,
            commands::destination_pick,
            commands::destinations_recent,
            commands::duplicates_cancel,
            commands::duplicates_find,
            commands::duplicates_trash,
            commands::file_decide,
            commands::file_move,
            commands::file_open,
            commands::file_rename,
            commands::file_reveal,
            commands::file_trash,
            commands::file_types,
            commands::files_ids,
            commands::files_move,
            commands::files_page,
            commands::files_groups,
            commands::folder_sizes,
            commands::folder_sizes_stop,
            commands::files_summary,
            commands::files_trash,
            commands::folder_add,
            commands::folder_add_confirmed,
            commands::folder_remove,
            commands::folder_rescan,
            commands::folder_set_subfolders,
            commands::folders_list,
            commands::icon_get,
            commands::icon_set,
            commands::memory_save,
            commands::name_check,
            commands::recovery_report,
            commands::redo,
            commands::review_queue,
            commands::rule_delete,
            commands::rule_save,
            commands::rules_apply,
            commands::rules_list,
            commands::rules_plan,
            commands::settings_get,
            commands::settings_set,
            commands::subfolders,
            commands::text_preview,
            commands::undo,
            commands::wallpaper_get,
            commands::live_glass,
        ])
        .setup(|app| {
            let data = data_folder(app)?;
            std::fs::create_dir_all(&data)?;
            let (engine, report) = Engine::open(&data.join("sorty.db"), Options::default())?;
            let memory = engine.interface_memory().unwrap_or_default();
            app.manage(AppState::new(engine, &report));
            let main = window::create(app, &memory)?;
            window::prepare(&main);
            if let Ok(Some(name)) = app.state::<AppState>().engine.stored(icon::SETTING) {
                icon::show(&main, &name);
                // An update installs fresh shortcuts.
                #[cfg(windows)]
                {
                    let app = app.handle().clone();
                    std::thread::spawn(move || icon::show_on_shortcuts(&app, &name));
                }
            }
            state::scan_all(app.handle());
            Ok(())
        })
        .on_window_event(|window, event| {
            let WindowEvent::Focused(focused) = event else {
                return;
            };
            if let Some(main) = window.app_handle().get_webview_window(window::MAIN) {
                window::save_memory(&main, !focused);
            }
            if *focused {
                state::window_focused(window.app_handle());
            }
        })
        .run(tauri::generate_context!());

    if let Err(error) = result {
        eprintln!("Sorty couldn't start: {error}");
        std::process::exit(1);
    }
}

/// Lets a development build run beside the real one without sharing data.
fn own_data() -> Option<PathBuf> {
    let folder = std::env::var_os("SORTY_DATA").filter(|_| cfg!(debug_assertions));
    folder.map(PathBuf::from)
}

fn data_folder(app: &App) -> tauri::Result<PathBuf> {
    own_data().map_or_else(|| app.path().app_local_data_dir(), Ok)
}
