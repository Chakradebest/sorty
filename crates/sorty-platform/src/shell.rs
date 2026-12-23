//! What File Explorer knows about a file: its type, picture and default app.

use std::ffi::OsStr;
use std::io;
use std::path::Path;

use windows::Win32::Foundation::SIZE;
use windows::Win32::Graphics::Gdi::{
    BI_RGB, BITMAP, BITMAPINFO, BITMAPINFOHEADER, DIB_RGB_COLORS, DeleteObject, GetDC, GetDIBits,
    GetObjectW, HBITMAP, ReleaseDC,
};
use windows::Win32::Storage::FileSystem::FILE_ATTRIBUTE_NORMAL;
use windows::Win32::System::Com::CoTaskMemFree;
use windows::Win32::UI::Shell::Common::ITEMIDLIST;
use windows::Win32::UI::Shell::{
    AssocIsDangerous, IShellItemImageFactory, SEE_MASK_NOASYNC, SHCreateItemFromParsingName,
    SHELLEXECUTEINFOW, SHFILEINFOW, SHGFI_TYPENAME, SHGFI_USEFILEATTRIBUTES, SHGetFileInfoW,
    SHOpenFolderAndSelectItems, SHParseDisplayName, SIIGBF_BIGGERSIZEOK, SIIGBF_ICONONLY,
    SIIGBF_INCACHEONLY, SIIGBF_THUMBNAILONLY, ShellExecuteExW,
};
use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
use windows::core::PCWSTR;

use crate::com::on_shell_thread;
use crate::path::{for_shell, wide};

/// Which picture to ask Windows for.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Picture {
    /// The contents, if an installed program can draw them.
    Thumbnail,
    /// Only one that Windows already has. Never reads the file, so it never
    /// downloads it.
    CachedThumbnail,
    /// The icon of the file's type.
    Icon,
}

/// Windows' name for a file type, such as "PNG File". Doesn't touch the file.
pub fn type_name(name: &OsStr) -> String {
    let name = wide(name);
    let mut info = SHFILEINFOW::default();
    // SAFETY: `name` is null-terminated and `info` has the size passed.
    // USEFILEATTRIBUTES means the file itself isn't accessed.
    unsafe {
        SHGetFileInfoW(
            PCWSTR(name.as_ptr()),
            FILE_ATTRIBUTE_NORMAL,
            Some(&mut info),
            size_of::<SHFILEINFOW>() as u32,
            SHGFI_TYPENAME | SHGFI_USEFILEATTRIBUTES,
        );
    }
    let end = info.szTypeName.iter().position(|unit| *unit == 0);
    String::from_utf16_lossy(&info.szTypeName[..end.unwrap_or(info.szTypeName.len())])
}

/// True for programs, scripts, installers, shortcuts and anything else that can
/// run code when opened.
pub fn is_program(path: &Path) -> bool {
    let Some(extension) = path.extension() else {
        return false;
    };
    let lower = extension.to_string_lossy().to_lowercase();
    // Windows' own list leaves out some file types that run code all the same.
    if matches!(
        lower.as_str(),
        "lnk"
            | "url"
            | "ps1"
            | "jar"
            | "py"
            | "pyw"
            | "appx"
            | "msix"
            | "msixbundle"
            | "iso"
            | "img"
            | "vhd"
            | "vhdx"
    ) {
        return true;
    }
    let mut dotted = std::ffi::OsString::from(".");
    dotted.push(extension);
    let dotted = wide(&dotted);
    // SAFETY: The string is null-terminated.
    unsafe { AssocIsDangerous(PCWSTR(dotted.as_ptr())) }.as_bool()
}

/// A picture as a BMP file with transparency, or `None` if Windows has none.
/// `size` is the longest side in pixels; the result can be smaller.
pub fn picture(path: &Path, size: i32, kind: Picture) -> Option<Vec<u8>> {
    let name = wide(&for_shell(path)?);
    let flags = match kind {
        Picture::Thumbnail => SIIGBF_THUMBNAILONLY | SIIGBF_BIGGERSIZEOK,
        Picture::CachedThumbnail => SIIGBF_THUMBNAILONLY | SIIGBF_INCACHEONLY,
        Picture::Icon => SIIGBF_ICONONLY,
    };
    on_shell_thread(move || {
        // SAFETY: `name` is null-terminated and COM is initialized here. The
        // bitmap is ours, and is deleted exactly once.
        unsafe {
            let factory: IShellItemImageFactory =
                SHCreateItemFromParsingName(PCWSTR(name.as_ptr()), None)?;
            let bitmap = factory.GetImage(SIZE { cx: size, cy: size }, flags)?;
            let file = to_bmp(bitmap);
            let _ = DeleteObject(bitmap.into());
            Ok(file)
        }
    })
    .ok()
    .flatten()
}

fn to_bmp(bitmap: HBITMAP) -> Option<Vec<u8>> {
    const FILE_HEADER: u32 = 14;
    // The V4 header is the oldest one with an alpha channel.
    const V4_HEADER: u32 = 108;
    const BI_BITFIELDS: u32 = 3;

    let mut details = BITMAP::default();
    // SAFETY: The buffer is a BITMAP of the size passed.
    let read = unsafe {
        GetObjectW(
            bitmap.into(),
            size_of::<BITMAP>() as i32,
            Some((&raw mut details).cast()),
        )
    };
    if read == 0 || details.bmWidth <= 0 || details.bmHeight <= 0 {
        return None;
    }
    let (width, height) = (details.bmWidth, details.bmHeight);
    let mut info = BITMAPINFO {
        bmiHeader: BITMAPINFOHEADER {
            biSize: size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: width,
            biHeight: height,
            biPlanes: 1,
            biBitCount: 32,
            biCompression: BI_RGB.0,
            ..Default::default()
        },
        ..Default::default()
    };
    let mut pixels = vec![0u8; width as usize * height as usize * 4];
    // SAFETY: `pixels` holds `height` rows of `width` 32-bit pixels, as `info`
    // says. The screen's device context is released right after use.
    let rows = unsafe {
        let screen = GetDC(None);
        let rows = GetDIBits(
            screen,
            bitmap,
            0,
            height as u32,
            Some(pixels.as_mut_ptr().cast()),
            &mut info,
            DIB_RGB_COLORS,
        );
        ReleaseDC(None, screen);
        rows
    };
    if rows != height {
        return None;
    }
    if pixels.iter().skip(3).step_by(4).all(|alpha| *alpha == 0) {
        // Some programs leave the alpha channel empty. The picture is opaque.
        pixels
            .iter_mut()
            .skip(3)
            .step_by(4)
            .for_each(|alpha| *alpha = 255);
    } else {
        remove_premultiplication(&mut pixels);
    }

    let mut file = Vec::with_capacity(pixels.len() + 122);
    file.extend(b"BM");
    file.extend((FILE_HEADER + V4_HEADER + pixels.len() as u32).to_le_bytes());
    file.extend([0; 4]);
    file.extend((FILE_HEADER + V4_HEADER).to_le_bytes());
    file.extend(V4_HEADER.to_le_bytes());
    file.extend(width.to_le_bytes());
    file.extend(height.to_le_bytes());
    file.extend(1u16.to_le_bytes());
    file.extend(32u16.to_le_bytes());
    file.extend(BI_BITFIELDS.to_le_bytes());
    file.extend((pixels.len() as u32).to_le_bytes());
    file.extend([0; 16]);
    for mask in [0x00FF_0000u32, 0x0000_FF00, 0x0000_00FF, 0xFF00_0000] {
        file.extend(mask.to_le_bytes());
    }
    file.extend(b"BGRs");
    file.resize((FILE_HEADER + V4_HEADER) as usize, 0);
    file.extend(pixels);
    Some(file)
}

/// The Shell scales colors by transparency; image files don't.
fn remove_premultiplication(pixels: &mut [u8]) {
    for pixel in pixels.chunks_mut(4) {
        let alpha = u32::from(pixel[3]);
        if alpha != 0 && alpha != 255 {
            for channel in &mut pixel[..3] {
                *channel = (u32::from(*channel) * 255 / alpha).min(255) as u8;
            }
        }
    }
}

/// Opens a file with its default app, as double-clicking it would.
///
/// # Errors
///
/// Fails if the user declined. If no app is set for this type, Windows asks for
/// one.
pub fn open(path: &Path) -> io::Result<()> {
    let name = for_shell(path).ok_or(io::ErrorKind::InvalidFilename)?;
    let folder = path.parent().and_then(for_shell).unwrap_or_default();
    let (name, folder) = (wide(&name), wide(&folder));
    on_shell_thread(move || {
        let mut request = SHELLEXECUTEINFOW {
            cbSize: size_of::<SHELLEXECUTEINFOW>() as u32,
            // NOASYNC, because this thread ends right after.
            fMask: SEE_MASK_NOASYNC,
            lpVerb: PCWSTR::null(),
            lpFile: PCWSTR(name.as_ptr()),
            lpDirectory: PCWSTR(folder.as_ptr()),
            nShow: SW_SHOWNORMAL.0,
            ..Default::default()
        };
        // SAFETY: The strings are null-terminated and outlive the call.
        unsafe { ShellExecuteExW(&mut request) }
    })?;
    Ok(())
}

/// Shows a file in File Explorer, selected.
///
/// # Errors
///
/// Fails if the file is gone.
pub fn reveal(path: &Path) -> io::Result<()> {
    let name = wide(&for_shell(path).ok_or(io::ErrorKind::InvalidFilename)?);
    on_shell_thread(move || {
        let mut item: *mut ITEMIDLIST = std::ptr::null_mut();
        // SAFETY: `name` is null-terminated, and the list Windows allocates is
        // freed exactly once.
        unsafe {
            SHParseDisplayName(PCWSTR(name.as_ptr()), None, &mut item, 0, None)?;
            let result = SHOpenFolderAndSelectItems(item, None, 0);
            CoTaskMemFree(Some(item.cast()));
            result
        }
    })?;
    Ok(())
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn knows_what_can_run() {
        for name in [
            "a.exe", "a.BAT", "a.lnk", "a.ps1", "a.js", "a.msi", "a.scr", "a.iso", "a.hta", "a.reg",
        ] {
            assert!(is_program(Path::new(name)), "{name}");
        }
        for name in ["a.txt", "a.pdf", "a.jpg", "a.docx", "a.zip", "exe", "a.mp4"] {
            assert!(!is_program(Path::new(name)), "{name}");
        }
    }

    #[test]
    fn names_types_without_a_file() {
        assert!(!type_name(OsStr::new("does not exist.txt")).is_empty());
    }

    #[test]
    fn draws_an_icon_as_a_bmp() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.txt");
        std::fs::write(&path, "x").unwrap();
        let icon = picture(&path, 96, Picture::Icon).unwrap();
        assert_eq!(&icon[..2], b"BM");
        assert_eq!(
            icon.len(),
            u32::from_le_bytes(icon[2..6].try_into().unwrap()) as usize
        );
        assert_eq!(picture(&path, 96, Picture::CachedThumbnail), None);
    }
}
