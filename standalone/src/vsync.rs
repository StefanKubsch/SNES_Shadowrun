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
//!
//! Without vsync the swap does not wait at all (seen under WSLg, 2026-12-17: about
//! 450 loops a second, the pacer measured a 400 Hz "refresh"). When the loop's own
//! time, swap included, stays well under the display's refresh period, the clock
//! sleeps to that period instead: a steady substitute refresh at the display mode's
//! rate (60 Hz when unknown). The loop's own time is measured after each sleep, so
//! a swap that blocks again (full screen with vsync) ends the substitute by itself.

use std::time::{Duration, Instant};

// Fence polls: the pause between them, and the longest wait (a sleeping display).
const POLL: Duration = Duration::from_micros(500);
const LIMIT: Duration = Duration::from_millis(100);
// The substitute refresh: its rate when the display reports none, the smoothing of
// the loop's own time, and the share of the period under which the swap counts as
// not waiting for the display.
const FALLBACK_HZ: f64 = 60.0;
const SMOOTH: f64 = 0.1;
const UNPACED: f64 = 0.5;

pub struct Clock {
    started: Instant,
    // The end of the last call: after its fence wait and any substitute sleep.
    last: Instant,
    // The smoothed loop time from one call's end to the next call, in ms.
    own_ms: Option<f64>,
}

impl Clock {
    pub fn new() -> Self {
        let now = Instant::now();
        Clock {
            started: now,
            last: now,
            own_ms: None,
        }
    }

    /// Begin a fresh refresh interval after waiting for events.
    pub fn resume_ms(&mut self) -> f64 {
        self.last = Instant::now();
        self.own_ms = None;
        (self.last - self.started).as_secs_f64() * 1000.0
    }

    /// Call after each swap with the display's refresh rate in Hz (0 when unknown):
    /// waits for the swap to execute, without vsync also for the substitute refresh,
    /// and returns the time in ms.
    pub fn refresh_ms(&mut self, display_hz: f64) -> f64 {
        self.wait_for_swap();
        let period_ms = 1000.0
            / if display_hz > 0.0 {
                display_hz
            } else {
                FALLBACK_HZ
            };
        let own_ms = self.last.elapsed().as_secs_f64() * 1000.0;
        let average = self
            .own_ms
            .map_or(own_ms, |average| average + SMOOTH * (own_ms - average));
        self.own_ms = Some(average);
        if average < UNPACED * period_ms {
            let due = self.last + Duration::from_secs_f64(period_ms / 1000.0);
            let now = Instant::now();
            if due > now {
                std::thread::sleep(due - now);
            }
        }
        self.last = Instant::now();
        self.started.elapsed().as_secs_f64() * 1000.0
    }

    fn wait_for_swap(&mut self) {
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
    }
}
