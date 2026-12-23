//! Operating system integration for Sorty.
//!
//! This is the only crate that may contain `unsafe` code. Everything it
//! exports is a safe wrapper, and nothing here ever replaces a file that is
//! already there.

mod trash;
#[cfg(unix)]
mod unix;

pub use trash::{RecycleError, Recycled, RestoreError};
#[cfg(unix)]
pub use unix::*;

#[cfg(windows)]
mod com;
#[cfg(windows)]
mod file;
#[cfg(windows)]
mod live_glass;
#[cfg(windows)]
mod path;
#[cfg(windows)]
mod recycle;
#[cfg(windows)]
pub mod shell;
#[cfg(windows)]
mod shortcuts;
#[cfg(windows)]
pub mod snap_button;
#[cfg(windows)]
mod wallpaper;
#[cfg(windows)]
pub mod web_view;
#[cfg(windows)]
mod window_icon;

#[cfg(windows)]
pub use file::{FileId, OpenFile, Snapshot, copy_new, free_space, is_cloud_only, times};
#[cfg(windows)]
pub use live_glass::{LiveGlass, LiveLook, LivePane};
#[cfg(windows)]
pub use path::{decode_path, encode_path, extended, is_same_path};
#[cfg(windows)]
pub use recycle::{find_recycled, recycle, restore};
#[cfg(windows)]
pub use shortcuts::set_shortcut_icon;
#[cfg(windows)]
pub use wallpaper::{Fit, Wallpaper, wallpaper_behind};
#[cfg(windows)]
pub use window_icon::set_window_icon;
