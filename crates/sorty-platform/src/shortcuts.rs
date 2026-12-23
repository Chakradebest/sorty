//! Sorty's own shortcuts. Windows takes the icon of a taskbar button, and of the
//! app in Start and Search, from the shortcut and not from the window.

use std::ffi::{OsStr, OsString};
use std::fs;
use std::os::windows::ffi::OsStringExt;
use std::path::{Path, PathBuf};

use windows::Win32::Storage::FileSystem::WIN32_FIND_DATAW;
use windows::Win32::System::Com::{
    CLSCTX_INPROC_SERVER, CoCreateInstance, CoTaskMemFree, IPersistFile, STGM_READWRITE,
};
use windows::Win32::UI::Shell::{
    FOLDERID_Desktop, FOLDERID_Programs, FOLDERID_RoamingAppData, IShellLinkW, KF_FLAG_DEFAULT,
    SHCNE_UPDATEITEM, SHCNF_PATHW, SHChangeNotify, SHGetKnownFolderPath, SLGP_RAWPATH, ShellLink,
};
use windows::core::{GUID, Interface, PCWSTR, Result};

use crate::com::on_shell_thread;
use crate::path::{is_same_path, wide};

/// Gives this app's shortcuts an icon: in Start, on the desktop, and pinned to the
/// taskbar. Shortcuts to anything else are left alone. Returns how many changed.
pub fn set_shortcut_icon(ico: &Path) -> usize {
    let Ok(program) = std::env::current_exe() else {
        return 0;
    };
    let ico = ico.to_path_buf();
    on_shell_thread(move || {
        let changed = shortcuts()
            .iter()
            .filter(|link| change(link, &program, &ico).unwrap_or(false))
            .count();
        Ok(changed)
    })
    .unwrap_or(0)
}

fn shortcuts() -> Vec<PathBuf> {
    let pinned = known_folder(&FOLDERID_RoamingAppData)
        .map(|folder| folder.join(r"Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar"));
    [
        known_folder(&FOLDERID_Programs),
        known_folder(&FOLDERID_Desktop),
        pinned,
    ]
    .into_iter()
    .flatten()
    .filter_map(|folder| fs::read_dir(folder).ok())
    .flatten()
    .flatten()
    .map(|entry| entry.path())
    .filter(|path| {
        path.extension()
            .is_some_and(|kind| kind.eq_ignore_ascii_case("lnk"))
    })
    .collect()
}

fn known_folder(id: &GUID) -> Option<PathBuf> {
    // SAFETY: The returned string is copied, then freed exactly once.
    unsafe {
        let path = SHGetKnownFolderPath(id, KF_FLAG_DEFAULT, None).ok()?;
        let copy = OsString::from_wide(path.as_wide());
        CoTaskMemFree(Some(path.as_ptr().cast()));
        Some(copy.into())
    }
}

/// Also when one of them is written in the old short form, such as `PROGRA~1`.
fn is_same_program(a: &Path, b: &Path) -> bool {
    is_same_path(a, b)
        || matches!((fs::canonicalize(a), fs::canonicalize(b)), (Ok(a), Ok(b)) if is_same_path(&a, &b))
}

/// False if the shortcut isn't ours or already has this icon.
fn change(link: &Path, program: &Path, ico: &Path) -> Result<bool> {
    let link = wide(link.as_os_str());
    let icon = wide(ico.as_os_str());
    // SAFETY: COM is initialized on this thread, strings are null-terminated and
    // outlive the calls, and the wrappers pass each buffer's length.
    unsafe {
        let shortcut: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?;
        let file: IPersistFile = shortcut.cast()?;
        file.Load(PCWSTR(link.as_ptr()), STGM_READWRITE)?;
        let mut target = [0u16; 1024];
        shortcut.GetPath(
            &mut target,
            std::ptr::null_mut::<WIN32_FIND_DATAW>(),
            SLGP_RAWPATH.0 as u32,
        )?;
        if !is_same_program(Path::new(&text(&target)), program) {
            return Ok(false);
        }
        let mut known = [0u16; 1024];
        let mut index = 0;
        shortcut.GetIconLocation(&mut known, &mut index)?;
        if is_same_path(Path::new(&text(&known)), ico) {
            return Ok(false);
        }
        shortcut.SetIconLocation(PCWSTR(icon.as_ptr()), 0)?;
        file.Save(PCWSTR(link.as_ptr()), true)?;
        SHChangeNotify(
            SHCNE_UPDATEITEM,
            SHCNF_PATHW,
            Some(link.as_ptr().cast()),
            None,
        );
    }
    Ok(true)
}

fn text(buffer: &[u16]) -> OsString {
    let end = buffer.iter().position(|unit| *unit == 0);
    OsStr::to_os_string(&OsString::from_wide(&buffer[..end.unwrap_or(buffer.len())]))
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    fn make(link: &Path, target: &Path) {
        let (link, target) = (wide(link.as_os_str()), wide(target.as_os_str()));
        on_shell_thread(move || {
            // SAFETY: As in `change`.
            unsafe {
                let shortcut: IShellLinkW =
                    CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?;
                shortcut.SetPath(PCWSTR(target.as_ptr()))?;
                shortcut
                    .cast::<IPersistFile>()?
                    .Save(PCWSTR(link.as_ptr()), true)
            }
        })
        .unwrap();
    }

    #[test]
    fn changes_only_shortcuts_to_this_program() {
        let dir = tempfile::tempdir().unwrap();
        let (program, other) = (dir.path().join("sorty.exe"), dir.path().join("other.exe"));
        let ico = dir.path().join("cat.ico");
        for file in [&program, &other, &ico] {
            fs::write(file, "").unwrap();
        }
        let (ours, theirs) = (dir.path().join("a.lnk"), dir.path().join("b.lnk"));
        make(&ours, &program);
        make(&theirs, &other);
        let before = fs::read(&theirs).unwrap();
        on_shell_thread(|| {
            assert!(change(&ours, &program, &ico)?);
            assert!(!change(&ours, &program, &ico)?, "already done");
            assert!(!change(&theirs, &program, &ico)?);
            Ok(())
        })
        .unwrap();
        assert_eq!(fs::read(&theirs).unwrap(), before);
    }
}
