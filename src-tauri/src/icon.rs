//! The app icons to choose from. Drawn by `tools/icons/draw.mjs`.

#[cfg(windows)]
use std::fs;

use tauri::WebviewWindow;
#[cfg(windows)]
use tauri::{AppHandle, Manager};

pub const DEFAULT: &str = "sorty";
/// Where the choice is stored.
pub const SETTING: &str = "icon";

macro_rules! icons {
    ($($name:literal),* $(,)?) => {
        const ICONS: &[(&str, &[u8])] =
            &[$(($name, include_bytes!(concat!("../icons/choices/", $name, ".ico")))),*];
    };
}

#[cfg(feature = "light")]
icons!["sorty"];
#[cfg(not(feature = "light"))]
icons![
    "sorty",
    "glass",
    "onyx",
    "dots",
    "geo",
    "paper",
    "blueprint",
    "raccoon",
    "duck",
    "rocket",
    "crayon",
    "blocks",
    "chrome",
    "sticker",
    "cassette",
    "holo",
    "pixel",
    "vinyl",
    "toast",
    "ghost",
    "cat",
    "bento",
    "plane",
    "titanium",
    "tabs",
    "drawer",
    "folder",
    "tray",
    "books",
    "pen",
    "letter",
    "compass",
];

pub fn exists(name: &str) -> bool {
    ICONS.iter().any(|(known, _)| *known == name)
}

/// Shows an icon on the window. An unknown name changes nothing. Only Windows lets
/// a running app choose; elsewhere the icon changes inside Sorty.
pub fn show(window: &WebviewWindow, name: &str) {
    #[cfg(not(windows))]
    let _ = (window, name);
    #[cfg(windows)]
    if let Some((_, ico)) = ICONS.iter().find(|(known, _)| *known == name)
        && let Ok(handle) = window.hwnd()
    {
        sorty_platform::set_window_icon(handle.0 as isize, ico);
    }
}

/// Gives the shortcuts the same icon, which is where the taskbar, Start and Search
/// take it from. Writes to disk, so not for the main thread.
#[cfg(windows)]
pub fn show_on_shortcuts(app: &AppHandle, name: &str) {
    let Some((name, ico)) = ICONS.iter().find(|(known, _)| *known == name) else {
        return;
    };
    let Ok(folder) = app
        .path()
        .app_local_data_dir()
        .map(|data| data.join("icons"))
    else {
        return;
    };
    // A shortcut points to a file. Each icon has its own, because Windows
    // remembers pictures by path.
    let file = folder.join(format!("{name}.ico"));
    if fs::read(&file).is_ok_and(|known| known == *ico)
        || (fs::create_dir_all(&folder).is_ok() && fs::write(&file, ico).is_ok())
    {
        if sorty_platform::set_shortcut_icon(&file) == 0 {
            return;
        }
        // The taskbar only looks again when it makes a new button.
        if let Some(window) = app.get_webview_window(crate::window::MAIN) {
            let _ = window.set_skip_taskbar(true);
            let _ = window.set_skip_taskbar(false);
            show(&window, name);
        }
    }
}
