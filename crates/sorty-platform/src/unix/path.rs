use std::ffi::OsStr;
use std::os::unix::ffi::OsStrExt;
use std::path::{Path, PathBuf};

/// Lossless bytes for storage.
pub fn encode_path(path: &Path) -> Vec<u8> {
    path.as_os_str().as_bytes().to_vec()
}

/// The reverse of [`encode_path`].
pub fn decode_path(bytes: &[u8]) -> PathBuf {
    OsStr::from_bytes(bytes).into()
}

/// Paths have only one form here.
pub fn extended(path: &Path) -> PathBuf {
    path.to_path_buf()
}

pub fn is_same_path(a: &Path, b: &Path) -> bool {
    a == b
}
