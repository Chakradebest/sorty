//! What the file manager knows about a file.

use std::ffi::OsStr;
use std::io;
use std::os::unix::fs::PermissionsExt;
use std::path::Path;
use std::process::{Command, Stdio};

/// Which picture to ask the system for.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Picture {
    Thumbnail,
    CachedThumbnail,
    Icon,
}

/// A plain name for a file type, such as "PNG file".
pub fn type_name(name: &OsStr) -> String {
    match Path::new(name).extension() {
        Some(extension) => format!("{} file", extension.to_string_lossy().to_uppercase()),
        None => "File".to_owned(),
    }
}

/// True for programs, scripts, installers and anything else that can run code when
/// opened.
pub fn is_program(path: &Path) -> bool {
    let extension = path
        .extension()
        .map(|extension| extension.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    let runs = matches!(
        extension.as_str(),
        "app"
            | "command"
            | "tool"
            | "terminal"
            | "workflow"
            | "scpt"
            | "applescript"
            | "pkg"
            | "mpkg"
            | "dmg"
            | "iso"
            | "webloc"
            | "desktop"
            | "appimage"
            | "run"
            | "bin"
            | "sh"
            | "bash"
            | "zsh"
            | "fish"
            | "csh"
            | "ksh"
            | "py"
            | "pyw"
            | "pl"
            | "rb"
            | "js"
            | "jar"
            | "deb"
            | "rpm"
            | "flatpakref"
            | "snap"
            | "exe"
            | "msi"
            | "bat"
            | "cmd"
            | "ps1"
    );
    runs || (extension.is_empty() || !is_known_document(&extension))
        && path
            .metadata()
            .is_ok_and(|found| found.is_file() && found.permissions().mode() & 0o111 != 0)
}

/// Drives formatted for Windows mark every file as a program.
fn is_known_document(extension: &str) -> bool {
    matches!(
        extension,
        "txt"
            | "md"
            | "pdf"
            | "jpg"
            | "jpeg"
            | "png"
            | "gif"
            | "webp"
            | "heic"
            | "bmp"
            | "svg"
            | "mp3"
            | "m4a"
            | "wav"
            | "flac"
            | "ogg"
            | "mp4"
            | "mov"
            | "mkv"
            | "webm"
            | "avi"
            | "doc"
            | "docx"
            | "xls"
            | "xlsx"
            | "ppt"
            | "pptx"
            | "odt"
            | "ods"
            | "csv"
            | "zip"
            | "json"
            | "html"
            | "htm"
            | "rtf"
    )
}

/// None yet: the interface then draws its own icon.
pub fn picture(_path: &Path, _size: i32, _kind: Picture) -> Option<Vec<u8>> {
    None
}

/// Opens a file with its default app, as double-clicking it would.
///
/// # Errors
///
/// Fails if no program could be started for it.
pub fn open(path: &Path) -> io::Result<()> {
    #[cfg(target_os = "macos")]
    return start(Command::new("/usr/bin/open").arg("--").arg(path));
    #[cfg(not(target_os = "macos"))]
    start(Command::new("xdg-open").arg(path))
}

/// Shows a file in the file manager, selected where that's possible.
///
/// # Errors
///
/// Fails if the file is gone.
pub fn reveal(path: &Path) -> io::Result<()> {
    path.symlink_metadata()?;
    #[cfg(target_os = "macos")]
    return start(Command::new("/usr/bin/open").arg("-R").arg("--").arg(path));
    #[cfg(not(target_os = "macos"))]
    start(Command::new("xdg-open").arg(path.parent().unwrap_or(path)))
}

/// Doesn't wait: some file managers only return when their window closes.
fn start(command: &mut Command) -> io::Result<()> {
    let mut child = command
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()?;
    std::thread::spawn(move || child.wait());
    Ok(())
}
