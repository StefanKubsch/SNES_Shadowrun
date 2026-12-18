//! Waiting for the display's next refresh in the kernel (Windows: the display driver's
//! vertical blank event, D3DKMTWaitForVerticalBlankEvent). The thread sleeps there and
//! uses no CPU, unlike a fence query issued before the swap has executed, which
//! NVIDIA's driver answers by spinning until it has (vsync.rs, measured 2026-12-18).
//! Elsewhere, or when the adapter cannot be opened, `wait` returns false and the caller
//! keeps its fence polling.

#[cfg(windows)]
mod imp {
    use std::ffi::c_void;

    #[repr(C)]
    struct OpenAdapterFromHdc {
        hdc: *mut c_void,
        adapter: u32,
        luid_low: u32,
        luid_high: i32,
        source: u32,
    }
    #[repr(C)]
    struct WaitForVerticalBlank {
        adapter: u32,
        device: u32,
        source: u32,
    }
    #[repr(C)]
    struct CloseAdapter {
        adapter: u32,
    }
    #[link(name = "gdi32")]
    unsafe extern "system" {
        fn D3DKMTOpenAdapterFromHdc(open: *mut OpenAdapterFromHdc) -> i32;
        fn D3DKMTWaitForVerticalBlankEvent(wait: *const WaitForVerticalBlank) -> i32;
        fn D3DKMTCloseAdapter(close: *const CloseAdapter) -> i32;
    }
    #[link(name = "user32")]
    unsafe extern "system" {
        fn GetDC(hwnd: *mut c_void) -> *mut c_void;
        fn ReleaseDC(hwnd: *mut c_void, hdc: *mut c_void) -> i32;
    }

    pub struct VBlank {
        hwnd: *mut c_void,
        // The open adapter and the window's output on it, for the display it was opened
        // on (SDL's display id; reopened when the window moves to another display).
        open: Option<(u32, u32)>,
        display: u32,
        failed: bool,
    }

    impl VBlank {
        pub fn new(hwnd: *mut c_void) -> Self {
            VBlank {
                hwnd,
                open: None,
                display: 0,
                failed: hwnd.is_null(),
            }
        }

        fn close(&mut self) {
            if let Some((adapter, _)) = self.open.take() {
                // SAFETY: a handle opened by D3DKMTOpenAdapterFromHdc.
                unsafe { D3DKMTCloseAdapter(&CloseAdapter { adapter }) };
            }
        }

        fn reopen(&mut self) {
            self.close();
            // SAFETY: the window handle stays valid while the program runs; the device
            // context is released at once.
            unsafe {
                let hdc = GetDC(self.hwnd);
                if hdc.is_null() {
                    return;
                }
                let mut open = OpenAdapterFromHdc {
                    hdc,
                    adapter: 0,
                    luid_low: 0,
                    luid_high: 0,
                    source: 0,
                };
                if D3DKMTOpenAdapterFromHdc(&mut open) >= 0 {
                    self.open = Some((open.adapter, open.source));
                }
                ReleaseDC(self.hwnd, hdc);
            }
        }

        /// Sleeps until the next refresh of the window's display; false when the
        /// event is not available.
        pub fn wait(&mut self, display: u32) -> bool {
            if self.failed {
                return false;
            }
            if self.open.is_none() || display != self.display {
                self.display = display;
                self.reopen();
            }
            let Some((adapter, source)) = self.open else {
                self.failed = true;
                return false;
            };
            let wait = WaitForVerticalBlank {
                adapter,
                device: 0,
                source,
            };
            // SAFETY: an open adapter handle and its output.
            if unsafe { D3DKMTWaitForVerticalBlankEvent(&wait) } < 0 {
                // The adapter may have gone (driver update, display change): try once
                // more with a fresh handle at the next call.
                self.close();
                return false;
            }
            true
        }
    }

    impl Drop for VBlank {
        fn drop(&mut self) {
            self.close();
        }
    }
}

#[cfg(not(windows))]
mod imp {
    pub struct VBlank;
    impl VBlank {
        pub fn new(_: *mut std::ffi::c_void) -> Self {
            VBlank
        }
        pub fn wait(&mut self, _: u32) -> bool {
            false
        }
    }
}

pub use imp::VBlank;
