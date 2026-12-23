//! macOS and Linux. The same promises as on Windows: nothing here ever replaces a
//! file, and a file that can't go to the trash stays where it is.

mod file;
mod path;
pub mod shell;
#[cfg_attr(target_os = "macos", path = "trash_macos.rs")]
#[cfg_attr(not(target_os = "macos"), path = "trash_linux.rs")]
mod trash;

pub use file::{FileId, OpenFile, Snapshot, copy_new, free_space, is_cloud_only, times};
pub use path::{decode_path, encode_path, extended, is_same_path};
pub use trash::{find_recycled, recycle, restore};
