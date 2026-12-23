//! The Recycle Bin.
//!
//! `IFileOperation::DeleteItem`, the usual call, permanently deletes a file it
//! can't recycle. `ITransferSource::RecycleItem` leaves it alone and returns an
//! error, so that is what Sorty uses.
//!
//! Restoring uses the same no-overwrite move as everything else, instead of the
//! Shell's restore, which asks whether to replace an existing file.

use std::fs;
use std::io;
use std::mem::ManuallyDrop;
use std::os::windows::ffi::OsStringExt;
use std::path::{Path, PathBuf};

use windows::Win32::Foundation::ERROR_SUCCESS;
use windows::Win32::Storage::FileSystem::{GetVolumeNameForVolumeMountPointW, GetVolumePathNameW};
use windows::Win32::System::Com::CoTaskMemFree;
use windows::Win32::System::Registry::{
    HKEY, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, RRF_RT_REG_DWORD, RegGetValueW,
};
use windows::Win32::UI::Shell::{
    BHID_Transfer, COPYENGINE_E_ACCESS_DENIED_SRC, COPYENGINE_E_ACCESSDENIED_READONLY,
    COPYENGINE_E_RECYCLE_BIN_NOT_FOUND, COPYENGINE_E_RECYCLE_FORCE_NUKE,
    COPYENGINE_E_RECYCLE_PATH_TOO_LONG, COPYENGINE_E_RECYCLE_SIZE_TOO_BIG,
    COPYENGINE_E_REQUIRES_ELEVATION, COPYENGINE_E_SHARING_VIOLATION_SRC, FOLDERID_RecycleBinFolder,
    IShellItem, ITransferSource, KF_FLAG_DEFAULT, SHCNE_UPDATEDIR, SHCNF_PATHW, SHChangeNotify,
    SHCreateItemFromParsingName, SHGetKnownFolderItem, SIGDN_FILESYSPATH, TSF_NORMAL,
};
use windows::core::{HRESULT, PCWSTR, w};

use crate::com::on_shell_thread;
use crate::file::{FileId, OpenFile};
use crate::path::{extended, for_shell, wide};
use crate::trash::{RecycleError, Recycled, RestoreError};

/// Moves a file to the Recycle Bin, or leaves it untouched.
///
/// # Errors
///
/// See [`RecycleError`].
pub fn recycle(path: &Path) -> Result<Recycled, RecycleError> {
    let name = for_shell(path).ok_or(RecycleError::UnsupportedPath)?;
    if is_turned_off(path) {
        return Err(RecycleError::TurnedOff);
    }
    let item = on_shell_thread(move || recycle_item(&wide(&name)))
        .map_err(|error| reason(error.code()))?;
    let id = OpenFile::open(&item)
        .and_then(|file| file.snapshot())
        .ok()
        .and_then(|snapshot| snapshot.id);
    Ok(Recycled { path: item, id })
}

/// Puts a recycled file back under its original name. Never replaces anything.
///
/// # Errors
///
/// See [`RestoreError`]. In every case, the item stays in the Recycle Bin.
pub fn restore(recycled: &Recycled, original: &Path) -> Result<(), RestoreError> {
    let not_found = |error: io::Error| match error.kind() {
        io::ErrorKind::NotFound => RestoreError::NotInRecycleBin,
        _ => RestoreError::Io(error),
    };
    let file = OpenFile::open(&recycled.path).map_err(not_found)?;
    // Windows may reuse the name once the bin has been emptied.
    let current = file.snapshot().map_err(RestoreError::Io)?.id;
    if recycled.id.is_none() || current != recycled.id {
        return Err(RestoreError::NotInRecycleBin);
    }
    let parent = original.parent().map(extended);
    if !parent.is_some_and(|folder| folder.is_dir()) {
        return Err(RestoreError::OriginalFolderMissing);
    }
    file.rename_to(original)
        .map_err(|error| match error.kind() {
            io::ErrorKind::AlreadyExists => RestoreError::NameTaken,
            _ => RestoreError::Io(error),
        })?;
    drop(file);
    forget_record(&recycled.path);
    Ok(())
}

/// Looks for a file in the Recycle Bin of the drive it came from. Slow with a
/// full bin; meant for recovery after a crash.
pub fn find_recycled(original: &Path, id: Option<FileId>) -> Option<Recycled> {
    let id = id?;
    let drive = original.ancestors().last()?;
    // One folder per user account. Windows only opens the user's own.
    fs::read_dir(drive.join("$Recycle.Bin"))
        .ok()?
        .flatten()
        .filter_map(|account| fs::read_dir(account.path()).ok())
        .flatten()
        .flatten()
        .filter(|item| item.file_name().to_string_lossy().starts_with("$R"))
        .map(|item| item.path())
        .find(|path| {
            let snapshot = OpenFile::open(path).and_then(|file| file.snapshot());
            snapshot.is_ok_and(|snapshot| snapshot.id == Some(id))
        })
        .map(|path| Recycled { path, id: Some(id) })
}

/// Windows keeps `$Rxxxxxx.ext` (the file) next to `$Ixxxxxx.ext` (where it came
/// from). With the file back in place, its record would show up as a broken
/// entry, so it's removed. Failing to do so is harmless.
fn forget_record(item: &Path) {
    let Some(suffix) = item
        .file_name()
        .and_then(|name| name.to_str())
        .and_then(|name| name.strip_prefix("$R"))
    else {
        return;
    };
    let record = item.with_file_name(format!("$I{suffix}"));
    if let Ok(record) = OpenFile::open(&record) {
        let _ = record.delete_permanently();
    }
    if let Some(folder) = item.parent().and_then(for_shell) {
        let folder = wide(&folder);
        // SAFETY: SHCNF_PATHW takes a null-terminated string, which outlives the call.
        unsafe {
            SHChangeNotify(
                SHCNE_UPDATEDIR,
                SHCNF_PATHW,
                Some(folder.as_ptr().cast()),
                None,
            )
        };
    }
}

fn recycle_item(name: &[u16]) -> windows::core::Result<PathBuf> {
    // SAFETY: `name` is null-terminated, COM is initialized on this thread, and
    // the returned string is freed exactly once after being copied.
    unsafe {
        let item: IShellItem = SHCreateItemFromParsingName(PCWSTR(name.as_ptr()), None)?;
        let bin: IShellItem =
            SHGetKnownFolderItem(&FOLDERID_RecycleBinFolder, KF_FLAG_DEFAULT, None)?;
        let source: ITransferSource = item.GetParent()?.BindToHandler(None, &BHID_Transfer)?;
        let recycled = source.RecycleItem(&item, &bin, TSF_NORMAL.0 as u32)?;
        let path = ManuallyDrop::new(recycled.GetDisplayName(SIGDN_FILESYSPATH)?);
        let copy = std::ffi::OsString::from_wide(path.as_wide());
        CoTaskMemFree(Some(path.as_ptr().cast()));
        Ok(copy.into())
    }
}

fn reason(code: HRESULT) -> RecycleError {
    match code {
        COPYENGINE_E_RECYCLE_FORCE_NUKE | COPYENGINE_E_RECYCLE_BIN_NOT_FOUND => {
            RecycleError::NoRecycleBin
        }
        COPYENGINE_E_RECYCLE_SIZE_TOO_BIG => RecycleError::TooLarge,
        COPYENGINE_E_RECYCLE_PATH_TOO_LONG => RecycleError::UnsupportedPath,
        COPYENGINE_E_SHARING_VIOLATION_SRC => RecycleError::InUse,
        COPYENGINE_E_ACCESS_DENIED_SRC
        | COPYENGINE_E_ACCESSDENIED_READONLY
        | COPYENGINE_E_REQUIRES_ELEVATION => RecycleError::AccessDenied,
        other => RecycleError::Other(other.0),
    }
}

/// Windows can be set to delete at once instead of recycling, per drive or by
/// policy. `RecycleItem` isn't documented for that case, so it's checked first.
fn is_turned_off(path: &Path) -> bool {
    let policy = w!(r"Software\Microsoft\Windows\CurrentVersion\Policies\Explorer");
    let by_policy = [HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE]
        .into_iter()
        .any(|root| read_flag(root, policy, w!("NoRecycleFiles")));
    by_policy
        || volume_guid(path).is_some_and(|guid| {
            let key = format!(
                r"Software\Microsoft\Windows\CurrentVersion\Explorer\BitBucket\Volume\{guid}"
            );
            let key = wide(key.as_ref());
            read_flag(HKEY_CURRENT_USER, PCWSTR(key.as_ptr()), w!("NukeOnDelete"))
        })
}

fn read_flag(root: HKEY, key: PCWSTR, name: PCWSTR) -> bool {
    let mut value = 0u32;
    let mut size = size_of::<u32>() as u32;
    // SAFETY: RRF_RT_REG_DWORD limits the result to four bytes, the size of `value`.
    let status = unsafe {
        RegGetValueW(
            root,
            key,
            name,
            RRF_RT_REG_DWORD,
            None,
            Some((&raw mut value).cast()),
            Some(&mut size),
        )
    };
    status == ERROR_SUCCESS && value != 0
}

/// `{xxxxxxxx-xxxx-...}` for the volume holding `path`.
fn volume_guid(path: &Path) -> Option<String> {
    let path = wide(&for_shell(path)?);
    let mut root = [0u16; 1024];
    let mut name = [0u16; 64];
    // SAFETY: Inputs are null-terminated; the wrappers pass each buffer's length.
    unsafe {
        GetVolumePathNameW(PCWSTR(path.as_ptr()), &mut root).ok()?;
        GetVolumeNameForVolumeMountPointW(PCWSTR(root.as_ptr()), &mut name).ok()?;
    }
    let name = String::from_utf16_lossy(&name);
    let start = name.find('{')?;
    let end = name.find('}')?;
    Some(name[start..=end].to_owned())
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn finds_the_volume_of_the_recycle_bin_setting() {
        let guid = volume_guid(&std::env::temp_dir()).unwrap();
        assert_eq!(guid.len(), 38, "{guid}");
    }
}
