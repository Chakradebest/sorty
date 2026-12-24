//! Main window setup: first show, and the native half of the title bar.

use std::collections::BTreeMap;
use std::time::Duration;

use tauri::{App, WebviewWindow, WebviewWindowBuilder};

pub const MAIN: &str = "main";

/// The interface shows the window after its first paint. If it can't, the
/// window still has to appear, or Sorty would be running with nothing visible.
const SHOW_FALLBACK: Duration = Duration::from_secs(5);

/// Opens the window that tauri.conf.json describes. The interface finds what it kept
/// already there, so it's drawn in the right colors from the first moment.
pub fn create(
    app: &App,
    memory: &BTreeMap<String, String>,
) -> Result<WebviewWindow, Box<dyn std::error::Error>> {
    let windows = &app.config().app.windows;
    let config = windows
        .iter()
        .find(|window| window.label == MAIN)
        .ok_or("the main window is missing from tauri.conf.json")?;
    let memory = serde_json::to_string(memory)?;
    Ok(WebviewWindowBuilder::from_config(app.handle(), config)?
        .initialization_script(format!("window.__SORTY_MEMORY__ = {memory};"))
        .build()?)
}

pub fn prepare(window: &WebviewWindow) {
    #[cfg(windows)]
    if let Err(error) = title_bar::attach(window) {
        // Only the Snap Layouts flyout is lost. The drawn button still works.
        eprintln!("Snap Layouts are unavailable: {error}");
    }
    show_if_interface_fails(window.clone());
}

pub fn bring_to_front(window: &WebviewWindow) {
    let _ = window.unminimize();
    let _ = window.show();
    let _ = window.set_focus();
}

/// Lets go of memory while the user is doing something else.
pub fn save_memory(window: &WebviewWindow, save: bool) {
    #[cfg(not(windows))]
    let _ = (window, save);
    #[cfg(windows)]
    let _ = window.with_webview(move |view| {
        sorty_platform::web_view::save_memory(&view.controller(), save);
    });
}

fn show_if_interface_fails(window: WebviewWindow) {
    std::thread::spawn(move || {
        std::thread::sleep(SHOW_FALLBACK);
        if matches!(window.is_visible(), Ok(false)) {
            let _ = window.show();
        }
    });
}

#[cfg(windows)]
mod title_bar {
    use serde::Serialize;
    use sorty_platform::snap_button::{Bounds, SnapButton};
    use tauri::{Emitter, WebviewWindow, WindowEvent};

    // These match `--spacing-title-bar` and `--spacing-caption` in tokens.css.
    const TITLE_BAR_HEIGHT: f64 = 40.0;
    const CAPTION_WIDTH: f64 = 46.0;
    /// Left free at the top so the window edge can still be dragged to resize.
    const RESIZE_EDGE: f64 = 6.0;

    const MAXIMIZE_BUTTON_EVENT: &str = "maximize-button";

    #[derive(Clone, Serialize)]
    struct MaximizeButton {
        hovered: bool,
        pressed: bool,
    }

    pub fn attach(window: &WebviewWindow) -> Result<(), Box<dyn std::error::Error>> {
        let target = window.clone();
        let button = SnapButton::attach(window.hwnd()?.0 as isize, move |state| {
            let payload = MaximizeButton {
                hovered: state.hovered,
                pressed: state.pressed,
            };
            let _ = target.emit_to(super::MAIN, MAXIMIZE_BUTTON_EVENT, payload);
        })?;
        place(window, button);

        let target = window.clone();
        window.on_window_event(move |event| {
            if matches!(
                event,
                WindowEvent::Resized(_) | WindowEvent::ScaleFactorChanged { .. }
            ) {
                place(&target, button);
            }
        });
        Ok(())
    }

    fn place(window: &WebviewWindow, button: SnapButton) {
        let (Ok(size), Ok(scale)) = (window.inner_size(), window.scale_factor()) else {
            return;
        };
        let maximized = window.is_maximized().unwrap_or(false);
        let _ = button.place(bounds(size.width, scale, maximized));
    }

    fn bounds(window_width: u32, scale: f64, maximized: bool) -> Bounds {
        let px = |value: f64| (value * scale).round() as i32;
        let top = if maximized { 0 } else { px(RESIZE_EDGE) };
        Bounds {
            x: window_width as i32 - px(CAPTION_WIDTH * 2.0),
            y: top,
            width: px(CAPTION_WIDTH),
            height: px(TITLE_BAR_HEIGHT) - top,
        }
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn covers_the_second_button_from_the_right() {
            let expected = Bounds {
                x: 1108,
                y: 6,
                width: 46,
                height: 34,
            };
            assert_eq!(bounds(1200, 1.0, false), expected);
        }

        #[test]
        fn follows_display_scaling() {
            let expected = Bounds {
                x: 1616,
                y: 9,
                width: 69,
                height: 51,
            };
            assert_eq!(bounds(1754, 1.5, false), expected);
        }

        #[test]
        fn reaches_the_screen_edge_when_maximized() {
            assert_eq!(bounds(1920, 1.0, true).y, 0);
        }
    }
}
