//! Changing a window's icon while it runs, in the title bar and on the taskbar.

use std::sync::{Mutex, PoisonError};

use windows::Win32::Foundation::{HWND, LPARAM, WPARAM};
use windows::Win32::UI::HiDpi::{GetDpiForWindow, GetSystemMetricsForDpi};
use windows::Win32::UI::WindowsAndMessaging::{
    CreateIconFromResourceEx, DestroyIcon, HICON, ICON_BIG, ICON_SMALL, LR_DEFAULTCOLOR, SM_CXICON,
    SM_CXSMICON, SendMessageW, WM_SETICON,
};

/// The icons in use, so they can be freed when others take their place.
static IN_USE: Mutex<[isize; 2]> = Mutex::new([0; 2]);

/// Shows the pictures of an `.ico` file on a window. Returns false if the file
/// can't be used; the window then keeps its icon.
pub fn set_window_icon(window: isize, ico: &[u8]) -> bool {
    let window = HWND(window as *mut _);
    // SAFETY: These calls accept any handle, and return 0 for an invalid one.
    let (small, big) = unsafe {
        let dpi = GetDpiForWindow(window).max(96);
        // The taskbar draws a little larger than the standard size.
        (
            GetSystemMetricsForDpi(SM_CXSMICON, dpi),
            GetSystemMetricsForDpi(SM_CXICON, dpi),
        )
    };
    let (Some(small), Some(big)) = (create(ico, small), create(ico, big)) else {
        return false;
    };
    // SAFETY: The icons are valid and stay so until they are replaced below.
    unsafe {
        for (kind, icon) in [(ICON_SMALL, small), (ICON_BIG, big)] {
            SendMessageW(
                window,
                WM_SETICON,
                Some(WPARAM(kind as usize)),
                Some(LPARAM(icon.0 as isize)),
            );
        }
        let mut in_use = IN_USE.lock().unwrap_or_else(PoisonError::into_inner);
        for old in std::mem::replace(&mut *in_use, [small.0 as isize, big.0 as isize]) {
            if old != 0 {
                let _ = DestroyIcon(HICON(old as *mut _));
            }
        }
    }
    true
}

fn create(ico: &[u8], size: i32) -> Option<HICON> {
    let picture = best_picture(ico, size.unsigned_abs())?;
    // SAFETY: The slice is one complete picture. Windows checks its contents.
    unsafe { CreateIconFromResourceEx(picture, true, 0x0003_0000, size, size, LR_DEFAULTCOLOR) }
        .ok()
}

/// The smallest picture that is at least `size`, or the largest there is.
fn best_picture(ico: &[u8], size: u32) -> Option<&[u8]> {
    let word = |at: usize| Some(u16::from_le_bytes(ico.get(at..at + 2)?.try_into().ok()?));
    let long = |at: usize| Some(u32::from_le_bytes(ico.get(at..at + 4)?.try_into().ok()?) as usize);
    if (word(0)?, word(2)?) != (0, 1) {
        return None;
    }
    let mut pictures = Vec::new();
    for index in 0..usize::from(word(4)?) {
        let entry = 6 + index * 16;
        // 0 stands for 256.
        let width = u32::from(ico.get(entry)?.wrapping_sub(1)) + 1;
        let (length, start) = (long(entry + 8)?, long(entry + 12)?);
        pictures.push((width, ico.get(start..start.checked_add(length)?)?));
    }
    pictures.sort_by_key(|(width, _)| *width);
    let enough = pictures.iter().find(|(width, _)| *width >= size);
    enough.or(pictures.last()).map(|(_, picture)| *picture)
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn picks_a_picture_that_is_large_enough() {
        let mut ico = vec![0, 0, 1, 0, 3, 0];
        for (index, width) in [32u8, 0, 16].into_iter().enumerate() {
            ico.extend([width, width, 0, 0, 1, 0, 32, 0, 1, 0, 0, 0]);
            ico.extend((54 + index as u32).to_le_bytes());
        }
        ico.extend([32, 255, 16]);
        assert_eq!(best_picture(&ico, 16), Some(&[16][..]));
        assert_eq!(best_picture(&ico, 24), Some(&[32][..]));
        assert_eq!(best_picture(&ico, 48), Some(&[255][..]), "0 means 256");
        assert_eq!(best_picture(&ico, 512), Some(&[255][..]));
        for length in 0..ico.len() {
            let _ = best_picture(&ico[..length], 32);
        }
        assert_eq!(best_picture(b"not an icon file", 32), None);
    }
}
