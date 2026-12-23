//! A disposable folder with an engine on top. Nothing here touches real files.
#![allow(dead_code)]

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;

use sorty_core::{
    Engine, FileState, IndexedFile, Options, ProtectedPaths, RecoveryReport, ScanSummary,
};
use tempfile::TempDir;

pub struct World {
    pub engine: Engine,
    pub inbox: PathBuf,
    pub sorted: PathBuf,
    pub folder: i64,
    pub dir: TempDir,
}

pub fn options() -> Options {
    Options {
        // The real ones include the temporary folder these tests live in.
        protected: ProtectedPaths {
            system: Vec::new(),
            home: None,
        },
        ..Options::default()
    }
}

pub fn copying() -> Options {
    Options {
        always_copy: true,
        ..options()
    }
}

pub fn open(dir: &Path, options: Options) -> (Engine, RecoveryReport) {
    Engine::open(&dir.join("sorty.db"), options).unwrap()
}

impl World {
    pub fn new(files: &[&str]) -> Self {
        Self::with(files, options())
    }

    pub fn with(files: &[&str], options: Options) -> Self {
        let dir = tempfile::tempdir().unwrap();
        let inbox = dir.path().join("inbox");
        let sorted = dir.path().join("sorted");
        fs::create_dir(&inbox).unwrap();
        fs::create_dir(&sorted).unwrap();
        for file in files {
            write(&inbox.join(file), file);
        }
        let (engine, _) = open(dir.path(), options);
        let folder = engine.add_folder(&inbox, true, false).unwrap().id;
        let world = Self {
            engine,
            inbox,
            sorted,
            folder,
            dir,
        };
        world.scan();
        world
    }

    pub fn scan(&self) -> ScanSummary {
        self.engine
            .scan(self.folder, &AtomicBool::new(false), |_| {})
            .unwrap()
    }

    pub fn find(&self, name: &str) -> IndexedFile {
        self.try_find(name)
            .unwrap_or_else(|| panic!("{name} isn't in the index"))
    }

    pub fn try_find(&self, name: &str) -> Option<IndexedFile> {
        use FileState::{Kept, Later, Missing, Moved, Pending, Trashed};
        [Pending, Kept, Later, Moved, Trashed, Missing]
            .into_iter()
            .flat_map(|state| self.engine.files(self.folder, state, u32::MAX).unwrap())
            .find(|file| file.path.ends_with(name))
    }

    pub fn id(&self, name: &str) -> i64 {
        self.find(name).id
    }

    pub fn state(&self, name: &str) -> FileState {
        self.find(name).state
    }
}

pub fn write(path: &Path, text: &str) {
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, text).unwrap();
}

pub fn read(path: impl AsRef<Path>) -> String {
    fs::read_to_string(path).unwrap()
}

/// Every file below a folder, by relative path.
pub fn listing(root: &Path) -> Vec<String> {
    let mut names = Vec::new();
    let mut waiting = vec![root.to_path_buf()];
    while let Some(dir) = waiting.pop() {
        for entry in fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            if path.is_dir() {
                waiting.push(path);
            } else {
                names.push(
                    path.strip_prefix(root)
                        .unwrap()
                        .to_string_lossy()
                        .replace('\\', "/"),
                );
            }
        }
    }
    names.sort();
    names
}

/// Hides a file the way this system's file manager does.
pub fn hide(path: &Path) {
    #[cfg(windows)]
    assert!(
        std::process::Command::new("attrib")
            .arg("+h")
            .arg(path)
            .status()
            .unwrap()
            .success()
    );
    #[cfg(not(windows))]
    {
        let name = path.file_name().unwrap().to_string_lossy();
        fs::rename(path, path.with_file_name(format!(".{name}"))).unwrap();
    }
}

/// Makes a folder appear in a second place. Needs no special rights.
pub fn link_folder(target: &Path, link: &Path) {
    #[cfg(windows)]
    assert!(
        std::process::Command::new("cmd")
            .args(["/c", "mklink", "/J"])
            .arg(link)
            .arg(target)
            .output()
            .unwrap()
            .status
            .success()
    );
    #[cfg(not(windows))]
    std::os::unix::fs::symlink(target, link).unwrap();
}

/// Takes away the right to list a folder, or gives it back.
pub fn set_readable(folder: &Path, readable: bool) {
    #[cfg(windows)]
    {
        let user = std::env::var("USERNAME").unwrap();
        let rights = if readable {
            ["/remove:d".to_owned(), user]
        } else {
            ["/deny".to_owned(), format!("{user}:(RD)")]
        };
        let changed = std::process::Command::new("icacls")
            .arg(folder)
            .args(rights)
            .output()
            .unwrap();
        assert!(changed.status.success());
    }
    #[cfg(not(windows))]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = if readable { 0o755 } else { 0o000 };
        fs::set_permissions(folder, fs::Permissions::from_mode(mode)).unwrap();
    }
}
