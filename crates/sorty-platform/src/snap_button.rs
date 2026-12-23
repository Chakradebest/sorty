//! Windows 11 Snap Layouts for a maximize button drawn in the web view.
//!
//! Windows shows the Snap Layouts flyout only when the window under the pointer
//! answers `WM_NCHITTEST` with `HTMAXBUTTON`. The web view covers the whole
//! client area and never does. So a small, invisible child window sits above
//! the drawn button, answers the hit test, and reports hover and press back so
//! the interface can draw them. Windows Terminal uses the same technique.

use std::cell::Cell;
use std::sync::Once;

use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::Controls::WM_MOUSELEAVE;
use windows::Win32::UI::Input::KeyboardAndMouse::{
    TME_LEAVE, TME_NONCLIENT, TRACKMOUSEEVENT, TrackMouseEvent,
};
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, GWLP_USERDATA, GetWindowLongPtrW, HTMAXBUTTON, HWND_TOP,
    IDC_ARROW, IsZoomed, LWA_ALPHA, LoadCursorW, PostMessageW, RegisterClassW, SC_MAXIMIZE,
    SC_RESTORE, SWP_NOACTIVATE, SWP_SHOWWINDOW, SetLayeredWindowAttributes, SetWindowLongPtrW,
    SetWindowPos, WM_NCDESTROY, WM_NCHITTEST, WM_NCLBUTTONDBLCLK, WM_NCLBUTTONDOWN, WM_NCLBUTTONUP,
    WM_NCMOUSELEAVE, WM_NCMOUSEMOVE, WM_SYSCOMMAND, WNDCLASSW, WS_CHILD, WS_CLIPSIBLINGS,
    WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_NOREDIRECTIONBITMAP,
};
use windows::core::{PCWSTR, w};

const CLASS_NAME: PCWSTR = w!("SortySnapButton");

/// How the drawn button should look.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct ButtonState {
    pub hovered: bool,
    pub pressed: bool,
}

/// Position in physical pixels, relative to the parent's client area.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Bounds {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

struct Context {
    parent: HWND,
    state: Cell<ButtonState>,
    notify: Box<dyn Fn(ButtonState)>,
}

impl Context {
    fn update(&self, next: ButtonState) {
        if self.state.replace(next) != next {
            (self.notify)(next);
        }
    }
}

/// A handle to the invisible hit-test window. The window itself lives until its
/// parent is destroyed.
#[derive(Clone, Copy)]
pub struct SnapButton {
    window: HWND,
}

// SAFETY: A window handle is a plain identifier. The only thing done with it
// after creation is SetWindowPos, which Windows allows from any thread and
// which reports an error once the window is gone.
unsafe impl Send for SnapButton {}
// SAFETY: As above; there is no shared state behind the handle.
unsafe impl Sync for SnapButton {}

impl SnapButton {
    /// Creates the hit-test window above `parent`'s content.
    ///
    /// The app manifest must declare Windows 8 or later in `supportedOS`;
    /// otherwise Windows refuses layered child windows.
    ///
    /// Must be called on the thread that owns `parent`. `notify` runs on that
    /// thread whenever hover or press changes.
    ///
    /// # Errors
    ///
    /// Returns the Windows error if the window can't be created.
    pub fn attach(
        parent: isize,
        notify: impl Fn(ButtonState) + 'static,
    ) -> windows::core::Result<Self> {
        let parent = HWND(parent as *mut _);
        register_class();
        let context = Box::into_raw(Box::new(Context {
            parent,
            state: Cell::default(),
            notify: Box::new(notify),
        }));

        // SAFETY: The class is registered, `parent` is only used as a handle
        // (Windows validates it), and `context` stays alive until WM_NCDESTROY
        // frees it, or until the failure branch below does.
        unsafe {
            let window = match CreateWindowExW(
                WS_EX_LAYERED | WS_EX_NOREDIRECTIONBITMAP | WS_EX_NOACTIVATE,
                CLASS_NAME,
                PCWSTR::null(),
                WS_CHILD | WS_CLIPSIBLINGS,
                0,
                0,
                0,
                0,
                Some(parent),
                None,
                None,
                None,
            ) {
                Ok(window) => window,
                Err(error) => {
                    drop(Box::from_raw(context));
                    return Err(error);
                }
            };
            // From here on, WM_NCDESTROY owns `context`.
            SetWindowLongPtrW(window, GWLP_USERDATA, context as isize);
            // The window has no surface (WS_EX_NOREDIRECTIONBITMAP), so nothing is
            // drawn. It must still count as opaque, or the pointer passes through.
            SetLayeredWindowAttributes(window, Default::default(), 255, LWA_ALPHA)?;
            Ok(Self { window })
        }
    }

    /// Moves the hit-test window over the drawn button.
    ///
    /// # Errors
    ///
    /// Returns the Windows error if the window no longer exists.
    pub fn place(&self, bounds: Bounds) -> windows::core::Result<()> {
        // SAFETY: SetWindowPos accepts any handle and reports invalid ones.
        unsafe {
            SetWindowPos(
                self.window,
                Some(HWND_TOP),
                bounds.x,
                bounds.y,
                bounds.width,
                bounds.height,
                SWP_NOACTIVATE | SWP_SHOWWINDOW,
            )
        }
    }
}

fn register_class() {
    static REGISTER: Once = Once::new();
    REGISTER.call_once(|| {
        // SAFETY: Every pointer in the class is static, and `window_proc` has
        // the signature Windows expects.
        unsafe {
            let class = WNDCLASSW {
                lpfnWndProc: Some(window_proc),
                hInstance: GetModuleHandleW(None).map(Into::into).unwrap_or_default(),
                hCursor: LoadCursorW(None, IDC_ARROW).unwrap_or_default(),
                lpszClassName: CLASS_NAME,
                ..Default::default()
            };
            RegisterClassW(&class);
        }
    });
}

unsafe extern "system" fn window_proc(
    window: HWND,
    message: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    // SAFETY: GWLP_USERDATA is either 0 or the pointer stored by `attach`,
    // which is valid until WM_NCDESTROY clears it. All messages arrive on the
    // owning thread, and `Context` is only ever borrowed immutably.
    let pointer = unsafe { GetWindowLongPtrW(window, GWLP_USERDATA) } as *mut Context;
    // SAFETY: As above.
    let Some(context) = (unsafe { pointer.as_ref() }) else {
        // SAFETY: Default handling with the arguments Windows supplied.
        return unsafe { DefWindowProcW(window, message, wparam, lparam) };
    };
    let state = context.state.get();

    match message {
        WM_NCHITTEST => return LRESULT(HTMAXBUTTON as isize),
        WM_NCMOUSEMOVE => {
            if !state.hovered {
                track_leave(window);
                context.update(ButtonState {
                    hovered: true,
                    ..state
                });
            }
            // Falls through: default handling is what opens Snap Layouts.
        }
        WM_NCMOUSELEAVE | WM_MOUSELEAVE => context.update(ButtonState::default()),
        // Default handling would start its own mouse loop and draw a classic button.
        WM_NCLBUTTONDOWN | WM_NCLBUTTONDBLCLK => {
            context.update(ButtonState {
                hovered: true,
                pressed: true,
            });
            return LRESULT(0);
        }
        WM_NCLBUTTONUP => {
            context.update(ButtonState {
                pressed: false,
                ..state
            });
            if state.pressed {
                toggle_maximize(context.parent);
            }
            return LRESULT(0);
        }
        WM_NCDESTROY => {
            // SAFETY: This is the last message, so nothing uses the pointer
            // after it is cleared and freed here.
            unsafe {
                SetWindowLongPtrW(window, GWLP_USERDATA, 0);
                drop(Box::from_raw(pointer));
            }
        }
        _ => {}
    }
    // SAFETY: Default handling with the arguments Windows supplied.
    unsafe { DefWindowProcW(window, message, wparam, lparam) }
}

fn track_leave(window: HWND) {
    let mut request = TRACKMOUSEEVENT {
        cbSize: size_of::<TRACKMOUSEEVENT>() as u32,
        dwFlags: TME_LEAVE | TME_NONCLIENT,
        hwndTrack: window,
        dwHoverTime: 0,
    };
    // SAFETY: `request` is fully initialized and outlives the call.
    unsafe {
        let _ = TrackMouseEvent(&mut request);
    }
}

fn toggle_maximize(parent: HWND) {
    // SAFETY: Both calls accept any handle. Posting avoids re-entering this
    // window procedure while the parent resizes.
    unsafe {
        let command = if IsZoomed(parent).as_bool() {
            SC_RESTORE
        } else {
            SC_MAXIMIZE
        };
        let _ = PostMessageW(
            Some(parent),
            WM_SYSCOMMAND,
            WPARAM(command as usize),
            LPARAM(0),
        );
    }
}
