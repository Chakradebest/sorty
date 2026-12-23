use std::thread;

use windows::Win32::Foundation::E_UNEXPECTED;
use windows::Win32::System::Com::{
    COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE, CoInitializeEx, CoUninitialize,
};
use windows::core::Result;

/// The Shell needs a single-threaded COM apartment, which the calling thread
/// may not have. A short-lived thread avoids imposing one.
pub(crate) fn on_shell_thread<T: Send>(work: impl FnOnce() -> Result<T> + Send) -> Result<T> {
    thread::scope(|scope| {
        scope
            .spawn(|| {
                // SAFETY: Balanced by CoUninitialize below on this same thread,
                // after `work` has released its COM objects.
                unsafe {
                    CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE).ok()?;
                    let result = work();
                    CoUninitialize();
                    result
                }
            })
            .join()
    })
    .unwrap_or_else(|_| Err(E_UNEXPECTED.into()))
}
