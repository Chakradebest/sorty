use std::env;
use std::path::{Path, PathBuf};

use sorty_platform::extended;

use crate::FolderRefusal;

/// Places Sorty won't index. Reviewing Windows' or an app's own files one by one
/// could only break things.
#[derive(Clone, Debug)]
pub struct ProtectedPaths {
    pub system: Vec<PathBuf>,
    pub home: Option<PathBuf>,
}

impl Default for ProtectedPaths {
    /// The real locations on this PC.
    #[cfg(windows)]
    fn default() -> Self {
        let paths = |names: &[&str]| {
            names
                .iter()
                .filter_map(env::var_os)
                .map(PathBuf::from)
                .collect::<Vec<_>>()
        };
        let home = env::var_os("USERPROFILE").map(PathBuf::from);
        let mut system = paths(&[
            "SystemRoot",
            "ProgramFiles",
            "ProgramFiles(x86)",
            "ProgramW6432",
            "ProgramData",
            "APPDATA",
            "LOCALAPPDATA",
        ]);
        system.extend(home.as_ref().map(|home| home.join("AppData")));
        Self { system, home }
    }

    /// The real locations on this computer.
    #[cfg(not(windows))]
    fn default() -> Self {
        let home = env::var_os("HOME").map(PathBuf::from);
        // Not `/home`, `/media`, `/mnt`, `/Users` or `/Volumes`, which hold people's files.
        let mut system: Vec<PathBuf> = [
            "/bin",
            "/boot",
            "/dev",
            "/etc",
            "/lib",
            "/lib64",
            "/proc",
            "/run/user",
            "/sbin",
            "/sys",
            "/usr",
            "/System",
            "/Library",
            "/Applications",
            "/private/etc",
        ]
        .map(PathBuf::from)
        .into();
        for own in ["Library", ".config", ".cache", ".local", ".ssh", ".Trash"] {
            system.extend(home.as_ref().map(|home| home.join(own)));
        }
        Self { system, home }
    }
}

impl ProtectedPaths {
    pub(crate) fn check(&self, folder: &Path, confirmed: bool) -> Result<(), FolderRefusal> {
        if folder.parent().is_none() {
            return Err(FolderRefusal::WholeDrive);
        }
        if self.system.iter().any(|system| contains(system, folder)) {
            return Err(FolderRefusal::SystemFolder);
        }
        if let Some(home) = &self.home {
            let is_home = contains(home, folder) && contains(folder, home);
            if is_home && !confirmed {
                return Err(FolderRefusal::NeedsConfirmation);
            }
            if is_home {
                return Ok(());
            }
        }
        // C:\Users holds every account's settings.
        if self.system.iter().any(|system| contains(folder, system)) {
            return Err(FolderRefusal::SystemFolder);
        }
        Ok(())
    }

    /// Skipped while indexing, for when the home folder itself was added.
    pub(crate) fn is_system(&self, folder: &Path) -> bool {
        self.system.iter().any(|system| contains(system, folder))
    }
}

/// True if `inner` is `outer` or inside it. Ignores case, except on Linux, where
/// names that differ in case are different files.
pub(crate) fn contains(outer: &Path, inner: &Path) -> bool {
    if cfg!(target_os = "linux") {
        return inner.starts_with(outer);
    }
    let fold = |path: &Path| PathBuf::from(extended(path).to_string_lossy().to_lowercase());
    fold(inner).starts_with(fold(outer))
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    fn protected() -> ProtectedPaths {
        ProtectedPaths {
            system: [r"C:\Windows", r"C:\Program Files", r"C:\Users\ana\AppData"]
                .map(PathBuf::from)
                .into(),
            home: Some(r"C:\Users\ana".into()),
        }
    }

    #[test]
    fn decides_which_folders_can_be_added() {
        use FolderRefusal::{NeedsConfirmation, SystemFolder, WholeDrive};
        for (folder, expected) in [
            (r"\\?\C:\", Err(WholeDrive)),
            (r"\\?\c:\windows\System32", Err(SystemFolder)),
            (r"\\?\C:\Users\ana\AppData\Local\Temp", Err(SystemFolder)),
            (r"\\?\C:\Users", Err(SystemFolder)),
            (r"\\?\C:\Users\ana", Err(NeedsConfirmation)),
            (r"\\?\C:\Users\ana\Downloads", Ok(())),
            (r"\\?\C:\Windows old photos", Ok(())),
            (r"\\?\D:\Photos", Ok(())),
        ] {
            assert_eq!(
                protected().check(Path::new(folder), false),
                expected,
                "{folder}"
            );
        }
        assert_eq!(protected().check(Path::new(r"C:\Users\ANA"), true), Ok(()));
    }

    #[test]
    fn knows_this_pc() {
        let real = ProtectedPaths::default();
        assert!(real.is_system(Path::new(r"C:\Windows\System32")));
        assert!(real.home.is_some());
    }
}

#[cfg(all(test, not(windows)))]
mod tests {
    use super::*;

    #[test]
    fn decides_which_folders_can_be_added() {
        use FolderRefusal::{NeedsConfirmation, SystemFolder, WholeDrive};
        let protected = ProtectedPaths {
            system: ["/usr", "/home/ana/.config"].map(PathBuf::from).into(),
            home: Some("/home/ana".into()),
        };
        for (folder, expected) in [
            ("/", Err(WholeDrive)),
            ("/usr/share", Err(SystemFolder)),
            ("/home/ana/.config/app", Err(SystemFolder)),
            ("/home", Err(SystemFolder)),
            ("/home/ana", Err(NeedsConfirmation)),
            ("/home/ana/Downloads", Ok(())),
            ("/usrdata", Ok(())),
        ] {
            assert_eq!(
                protected.check(Path::new(folder), false),
                expected,
                "{folder}"
            );
        }
    }
}
