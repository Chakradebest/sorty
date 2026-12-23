//! Where the desktop's wallpaper is, so that glass can show it bent.

use std::ffi::OsString;
use std::os::windows::ffi::OsStringExt;
use std::path::PathBuf;

use windows::Win32::Foundation::HWND;
use windows::Win32::Graphics::Gdi::{
    GetMonitorInfoW, MONITOR_DEFAULTTONEAREST, MONITORINFO, MonitorFromWindow,
};
use windows::Win32::System::Com::{CLSCTX_ALL, CoCreateInstance, CoTaskMemFree};
use windows::Win32::UI::Shell::{
    DWPOS_CENTER, DWPOS_FIT, DWPOS_SPAN, DWPOS_STRETCH, DWPOS_TILE, DesktopWallpaper,
    IDesktopWallpaper,
};
use windows::core::{PCWSTR, PWSTR};

use crate::com::on_shell_thread;

/// How the picture fills the screen.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Fit {
    Fill,
    Fit,
    Stretch,
    Center,
    Tile,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Wallpaper {
    pub path: PathBuf,
    pub fit: Fit,
    /// Behind and around the picture, as red, green and blue.
    pub color: [u8; 3],
    /// What the picture is laid over, in pixels: left, top, width and height.
    pub area: [i32; 4],
}

/// The wallpaper of the screen that a window is on, or `None` for a plain color.
pub fn wallpaper_behind(window: isize) -> Option<Wallpaper> {
    let mut screen = MONITORINFO {
        cbSize: size_of::<MONITORINFO>() as u32,
        ..Default::default()
    };
    // SAFETY: These accept any handle, and the structure states its size.
    unsafe {
        let monitor = MonitorFromWindow(HWND(window as *mut _), MONITOR_DEFAULTTONEAREST);
        GetMonitorInfoW(monitor, &mut screen).ok().ok()?;
    }
    let wanted = screen.rcMonitor;
    on_shell_thread(move || {
        // SAFETY: COM is initialized on this thread, and every string that Windows
        // allocates is freed once by `take`.
        unsafe {
            let desktop: IDesktopWallpaper = CoCreateInstance(&DesktopWallpaper, None, CLSCTX_ALL)?;
            let position = desktop.GetPosition()?;
            let color = desktop.GetBackgroundColor()?.0.to_le_bytes();
            let mut whole = wanted;
            let mut path = None;
            for index in 0..desktop.GetMonitorDevicePathCount()? {
                let id = desktop.GetMonitorDevicePathAt(index)?;
                // Fails for screens that are no longer connected.
                if let Ok(area) = desktop.GetMonitorRECT(PCWSTR(id.0)) {
                    if area == wanted {
                        path = Some(take(desktop.GetWallpaper(PCWSTR(id.0))?));
                    }
                    whole.left = whole.left.min(area.left);
                    whole.top = whole.top.min(area.top);
                    whole.right = whole.right.max(area.right);
                    whole.bottom = whole.bottom.max(area.bottom);
                }
                CoTaskMemFree(Some(id.0.cast()));
            }
            // One picture across all screens.
            let area = if position == DWPOS_SPAN {
                whole
            } else {
                wanted
            };
            let fit = match position {
                DWPOS_FIT => Fit::Fit,
                DWPOS_STRETCH => Fit::Stretch,
                DWPOS_CENTER => Fit::Center,
                DWPOS_TILE => Fit::Tile,
                _ => Fit::Fill,
            };
            Ok(path
                .filter(|path| !path.as_os_str().is_empty())
                .map(|path| Wallpaper {
                    path,
                    fit,
                    color: [color[0], color[1], color[2]],
                    area: [
                        area.left,
                        area.top,
                        area.right - area.left,
                        area.bottom - area.top,
                    ],
                }))
        }
    })
    .ok()
    .flatten()
}

/// # Safety
///
/// `text` must be null-terminated and allocated by COM, and isn't valid afterwards.
unsafe fn take(text: PWSTR) -> PathBuf {
    // SAFETY: As the caller promises.
    unsafe {
        let copy = OsString::from_wide(text.as_wide());
        CoTaskMemFree(Some(text.0.cast()));
        copy.into()
    }
}
