use std::ffi::{OsStr, OsString};
use std::path::{Path, PathBuf};

use crate::Error;
use crate::error::{NameProblem, Result};

/// Checks a name typed by the user against Windows' rules.
///
/// # Errors
///
/// Returns the first problem found.
pub fn check_name(name: &str) -> Result<(), NameProblem> {
    if name.trim().is_empty() || name == "." || name == ".." {
        return Err(NameProblem::Empty);
    }
    let forbidden = |c: &char| c.is_control() || r#"<>:"/\|?*"#.contains(*c);
    if let Some(character) = name.chars().find(forbidden) {
        return Err(NameProblem::Character(character));
    }
    if name.ends_with(['.', ' ']) {
        return Err(NameProblem::Ending);
    }
    if name.encode_utf16().count() > 255 {
        return Err(NameProblem::TooLong);
    }
    if is_reserved(name) {
        return Err(NameProblem::Reserved);
    }
    Ok(())
}

fn is_reserved(name: &str) -> bool {
    let stem = name.split('.').next().unwrap_or_default().trim_end();
    let stem = stem.to_ascii_uppercase();
    let numbered = |device: &str| {
        stem.strip_prefix(device)
            .is_some_and(|rest| matches!(rest, "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9"))
    };
    matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL") || numbered("COM") || numbered("LPT")
}

/// A name as shown to the user. Characters that are invisible or reverse the
/// text become visible marks, so `gpj.exe` can't pose as a `.jpg`.
pub fn display_name(name: &OsStr) -> String {
    name.to_string_lossy()
        .chars()
        .map(|character| match character {
            '\u{200B}'..='\u{200F}'
            | '\u{202A}'..='\u{202E}'
            | '\u{2060}'..='\u{2069}'
            | '\u{FEFF}' => char::REPLACEMENT_CHARACTER,
            other if other.is_control() => char::REPLACEMENT_CHARACTER,
            other => other,
        })
        .collect()
}

/// Lower case and without the dot, or empty.
pub(crate) fn extension(path: &Path) -> String {
    path.extension()
        .map(|extension| extension.to_string_lossy().to_lowercase())
        .unwrap_or_default()
}

/// "report (2).pdf" for "report.pdf": the first such name that is free now.
pub(crate) fn free_name(path: &Path) -> PathBuf {
    let stem = path.file_stem().unwrap_or_default();
    for number in 2u32.. {
        let mut name = OsString::from(stem);
        name.push(format!(" ({number})"));
        if let Some(extension) = path.extension() {
            name.push(".");
            name.push(extension);
        }
        let candidate = path.with_file_name(name);
        if !exists(&candidate) {
            return candidate;
        }
    }
    unreachable!("a folder can't hold four billion files")
}

pub(crate) fn name_taken(path: &Path) -> Error {
    let free = free_name(path);
    let suggestion = free.file_name().unwrap_or(OsStr::new("")).to_string_lossy();
    Error::NameTaken {
        suggestion: suggestion.into_owned(),
    }
}

/// True for anything with that name, including links to nowhere.
pub(crate) fn exists(path: &Path) -> bool {
    sorty_platform::extended(path).symlink_metadata().is_ok()
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn accepts_ordinary_names() {
        for name in [
            "report.pdf",
            ".gitignore",
            "a..b",
            "Größe 1.txt",
            "console.log",
            "com10",
            "…",
        ] {
            assert_eq!(check_name(name), Ok(()), "{name}");
        }
    }

    #[test]
    fn explains_problems() {
        use NameProblem::{Character, Empty, Ending, Reserved, TooLong};
        let long = "é".repeat(256);
        for (name, problem) in [
            ("", Empty),
            ("  ", Empty),
            ("..", Empty),
            ("a/b", Character('/')),
            (r"..\a", Character('\\')),
            ("a:b", Character(':')),
            ("a\u{0}", Character('\u{0}')),
            ("a.", Ending),
            ("a ", Ending),
            ("nul", Reserved),
            ("Com1.txt", Reserved),
            (&long, TooLong),
        ] {
            assert_eq!(check_name(name), Err(problem), "{name:?}");
        }
    }

    #[test]
    fn shows_characters_that_would_hide_or_reverse() {
        let name = OsStr::new("invoice\u{202E}gpj.exe");
        assert_eq!(display_name(name), "invoice\u{FFFD}gpj.exe");
        assert_eq!(display_name(OsStr::new("Größe שלום.txt")), "Größe שלום.txt");
    }

    #[test]
    fn numbers_until_free() {
        let dir = tempfile::tempdir().unwrap();
        for name in ["a.txt", "a (2).txt", "b"] {
            std::fs::write(dir.path().join(name), "").unwrap();
        }
        assert_eq!(
            free_name(&dir.path().join("a.txt")),
            dir.path().join("a (3).txt")
        );
        assert_eq!(free_name(&dir.path().join("b")), dir.path().join("b (2)"));
    }
}
