//! Path forms. Windows names are 16-bit units that aren't always valid
//! Unicode, so paths are never passed around as `String`.

use std::ffi::{OsStr, OsString};
use std::os::windows::ffi::{OsStrExt, OsStringExt};
use std::path::{Component, Path, PathBuf, Prefix};

/// Null-terminated UTF-16 for Windows calls.
pub(crate) fn wide(path: &OsStr) -> Vec<u16> {
    path.encode_wide().chain([0]).collect()
}

/// Lossless bytes for storage.
pub fn encode_path(path: &Path) -> Vec<u8> {
    path.as_os_str()
        .encode_wide()
        .flat_map(u16::to_le_bytes)
        .collect()
}

/// The reverse of [`encode_path`].
pub fn decode_path(bytes: &[u8]) -> PathBuf {
    let units: Vec<u16> = bytes
        .as_chunks::<2>()
        .0
        .iter()
        .map(|pair| u16::from_le_bytes(*pair))
        .collect();
    OsString::from_wide(&units).into()
}

/// The `\\?\` form of an absolute path. It has no 260-character limit, and
/// names such as `aux.txt` or `notes.` mean exactly what they say.
pub fn extended(path: &Path) -> PathBuf {
    let mut parts = path.components();
    let Some(Component::Prefix(prefix)) = parts.next() else {
        return path.to_path_buf();
    };
    let mut out = match prefix.kind() {
        Prefix::Disk(letter) => OsString::from(format!(r"\\?\{}:", char::from(letter))),
        Prefix::UNC(server, share) => {
            let mut root = OsString::from(r"\\?\UNC\");
            root.push(server);
            root.push(r"\");
            root.push(share);
            root
        }
        _ => return path.to_path_buf(),
    };
    for part in parts {
        if part != Component::RootDir {
            out.push(r"\");
            out.push(part.as_os_str());
        }
    }
    out.into()
}

/// Compares paths the way Windows does by default, ignoring case.
pub fn is_same_path(a: &Path, b: &Path) -> bool {
    let fold = |path: &Path| extended(path).as_os_str().to_ascii_lowercase();
    fold(a) == fold(b) || {
        let (a, b) = (extended(a), extended(b));
        a.to_string_lossy().to_lowercase() == b.to_string_lossy().to_lowercase()
    }
}

/// The ordinary form the Shell needs, or `None` if removing `\\?\` would make
/// the path mean a different file.
pub(crate) fn for_shell(path: &Path) -> Option<OsString> {
    let mut parts = path.components();
    let Component::Prefix(prefix) = parts.next()? else {
        return None;
    };
    let mut out = match prefix.kind() {
        Prefix::Disk(letter) | Prefix::VerbatimDisk(letter) => {
            OsString::from(format!("{}:", char::from(letter)))
        }
        Prefix::UNC(server, share) | Prefix::VerbatimUNC(server, share) => {
            let mut root = OsString::from(r"\\");
            root.push(server);
            root.push(r"\");
            root.push(share);
            root
        }
        _ => return None,
    };
    for part in parts {
        match part {
            Component::RootDir => {}
            Component::Normal(name) if is_plain_name(name) => {
                out.push(r"\");
                out.push(name);
            }
            _ => return None,
        }
    }
    Some(out)
}

fn is_plain_name(name: &OsStr) -> bool {
    let text = name.to_string_lossy();
    let stem = text.split('.').next().unwrap_or_default().trim_end();
    let stem = stem.to_ascii_uppercase();
    let numbered = |device: &str| {
        stem.strip_prefix(device).is_some_and(|rest| {
            let mut rest = rest.chars();
            matches!(rest.next(), Some('1'..='9' | '¹' | '²' | '³')) && rest.next().is_none()
        })
    };
    let device = matches!(
        stem.as_str(),
        "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$"
    ) || numbered("COM")
        || numbered("LPT");
    !device && !text.ends_with(['.', ' ']) && !text.contains(':')
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn storage_keeps_names_that_are_not_unicode() {
        let name = OsString::from_wide(&[0x43, 0x3A, 0x5C, 0xD800, 0x61]);
        let path = PathBuf::from(name);
        assert_eq!(decode_path(&encode_path(&path)), path);
    }

    #[test]
    fn extended_paths() {
        let check = |from: &str, to: &str| assert_eq!(extended(Path::new(from)), Path::new(to));
        check(r"C:\a\b.txt", r"\\?\C:\a\b.txt");
        check(r"\\nas\share\b.txt", r"\\?\UNC\nas\share\b.txt");
        check(r"\\?\C:\a", r"\\?\C:\a");
    }

    #[test]
    fn same_path_ignores_case_in_every_script() {
        assert!(is_same_path(Path::new(r"C:\Ü\É"), Path::new(r"\\?\c:\ü\é")));
        assert!(!is_same_path(Path::new(r"C:\a"), Path::new(r"C:\b")));
    }

    #[test]
    fn shell_refuses_names_it_would_misread() {
        for name in [
            "aux.txt",
            "notes.",
            "trailing ",
            "COM1",
            "a:stream",
            "NUL .txt",
        ] {
            let path = PathBuf::from(format!(r"\\?\C:\x\{name}"));
            assert_eq!(for_shell(&path), None, "{name}");
        }
        let plain = for_shell(Path::new(r"\\?\C:\x\common 1.txt"));
        assert_eq!(plain, Some(r"C:\x\common 1.txt".into()));
    }
}
