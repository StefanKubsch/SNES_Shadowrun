//! The time of each display refresh for the picture pacing (display.mjs pace, the
//! page's FramePacer), as requestAnimationFrame gives the page.
//!
//! After each swap the display thread waits until the GPU has executed it, polling a
//! fence with short sleeps, and takes the time then. In a window the swap itself
//! blocks until the refresh; in full screen it does not (the driver queues pictures),
//! so the time after the swap was no refresh time there (2026-12-17: the pacer lost its
//! lock, pictures stuttered and the sound ran dry). Waiting for the executed swap keeps
//! the loop at one picture per refresh and no picture queued ahead. glFinish or a
//! blocking fence wait would do the same but busy-wait a core on NVIDIA's driver.

use std::time::{Duration, Instant};

// Fence polls: the pause between them, and the longest wait (a sleeping display).
const POLL: Duration = Duration::from_micros(500);
const LIMIT: Duration = Duration::from_millis(100);

pub struct Clock {
    started: Instant,
}

impl Clock {
    pub fn new() -> Self {
        Clock {
            started: Instant::now(),
        }
    }

    /// Call after each swap: waits for it to execute and returns the time in ms.
    pub fn refresh_ms(&mut self) -> f64 {
        // SAFETY: the display thread owns the current OpenGL context.
        unsafe {
            let fence = gl::FenceSync(gl::SYNC_GPU_COMMANDS_COMPLETE, 0);
            if !fence.is_null() {
                let waited = Instant::now();
                let mut flags = gl::SYNC_FLUSH_COMMANDS_BIT;
                while waited.elapsed() < LIMIT {
                    let state = gl::ClientWaitSync(fence, flags, 0);
                    if state != gl::TIMEOUT_EXPIRED {
                        break;
                    }
                    flags = 0;
                    std::thread::sleep(POLL);
                }
                gl::DeleteSync(fence);
            }
        }
        self.started.elapsed().as_secs_f64() * 1000.0
    }
}
