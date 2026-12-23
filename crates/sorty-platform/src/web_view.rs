//! Memory use of the web view.

use webview2_com::Microsoft::Web::WebView2::Win32::{
    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
    ICoreWebView2_19, ICoreWebView2Controller,
};
use windows_core::Interface;

/// Asks the web view to give back memory it can do without, such as pictures it
/// keeps in case they're shown again. Everything keeps working, a little slower
/// at first.
pub fn save_memory(controller: &ICoreWebView2Controller, save: bool) {
    let level = if save {
        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
    } else {
        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
    };
    // SAFETY: The controller is a live COM object, used on its own thread.
    // Older web views lack this interface, and then nothing happens.
    unsafe {
        if let Ok(view) = controller.CoreWebView2()
            && let Ok(view) = view.cast::<ICoreWebView2_19>()
        {
            let _ = view.SetMemoryUsageTargetLevel(level);
        }
    }
}
