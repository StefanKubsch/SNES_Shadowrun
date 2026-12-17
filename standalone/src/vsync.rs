//! The time of each display refresh for the picture pacing (display.mjs pace, the
//! page's FramePacer), as requestAnimationFrame gives the page.
//!
//! After each swap the display thread waits until the GPU has executed it, polling a
//! fence with short sleeps, and takes the time then. The driver can queue the swap
//! and return before the refresh, depending on the window mode and driver. Using
//! that early timestamp in full screen made the pacer lose its lock (2026-12-17).
//! Waiting for the executed swap keeps the loop at one picture per refresh
//! with no picture queued ahead. glFinish or a
//! blocking fence wait would do the same but busy-wait a core on NVIDIA's driver.
//!
//! Without vsync the swap does not wait at all (seen under WSLg, 2026-12-17: about
//! 450 loops a second, the pacer measured a 400 Hz "refresh"). When the loop's own
//! time, swap included, stays well under the display's refresh period, the clock
//! sleeps to that period instead: a steady substitute refresh at the display mode's
//! rate (60 Hz when unknown). The loop's own time is measured after each sleep, so
//! a swap that blocks again (full screen with vsync) ends the substitute by itself.
//!
//! The first fence query flushes the fence to the GPU, and that flush itself blocks
//! until the driver has executed the queued swap. NVIDIA's driver (621.47, Windows,
//! 2026-12-17) spun the CPU for about 12 ms in roughly a third of those flushes, about
//! a fifth of a core in total. While the previous fence wait lasted a good part of a
//! refresh period (the swap is bound to the display), the thread therefore sleeps
//! until `EARLY` before the expected executed swap and only then flushes and polls.
//! A swap executed before that point is timestamped late by up to `EARLY`; a missed
//! refresh only adds polls. The swap stays counted as bound only while it is still
//! pending at that point, so a display that stops pacing returns to the substitute.

use std::time::{Duration, Instant};

// Fence polls: the pause between them, and the longest wait (a sleeping display).
const POLL: Duration = Duration::from_micros(500);
const LIMIT: Duration = Duration::from_millis(100);
// How long before the expected executed swap the first fence query is made; the
// share of the refresh period a fence wait needs to count as bound to the display;
// and after that early sleep, the wait that still counts as bound.
const EARLY: Duration = Duration::from_millis(2);
const BOUND: f64 = 0.25;
const PENDING: Duration = Duration::from_micros(250);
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
    // Whether the last fence wait was bound to the display's refresh.
    bound: bool,
}

pub struct Refresh {
    pub at_ms: f64,
    pub fence: Duration,
    pub fallback: Duration,
    // Thread CPU cycles in the fence wait (only when profiling).
    pub fence_cycles: u64,
}

impl Clock {
    pub fn new() -> Self {
        let now = Instant::now();
        Clock {
            started: now,
            last: now,
            own_ms: None,
            bound: false,
        }
    }

    /// Begin a fresh refresh interval after waiting for events.
    pub fn resume_ms(&mut self) -> f64 {
        self.last = Instant::now();
        self.own_ms = None;
        self.bound = false;
        (self.last - self.started).as_secs_f64() * 1000.0
    }

    /// Call after each swap with the display's refresh rate in Hz (0 when unknown):
    /// waits for the swap to execute, without vsync also for the substitute refresh,
    /// and returns the timestamp and wait durations.
    pub fn refresh(&mut self, display_hz: f64, profile: bool) -> Refresh {
        let started = Instant::now();
        let cycles = profile.then(crate::display_profile::thread_cycles);
        let period_ms = 1000.0
            / if display_hz > 0.0 {
                display_hz
            } else {
                FALLBACK_HZ
            };
        let period = Duration::from_secs_f64(period_ms / 1000.0);
        let first_query = self.last + period.saturating_sub(EARLY);
        let slept = self.bound && first_query > started;
        if slept {
            std::thread::sleep(first_query - started);
        }
        let waited = Instant::now();
        self.wait_for_swap();
        let completed = Instant::now();
        let fence_cycles =
            cycles.map_or(0, |cycles| crate::display_profile::thread_cycles() - cycles);
        self.bound = completed - waited
            >= if slept {
                PENDING
            } else {
                period.mul_f64(BOUND)
            };
        let own_ms = (completed - self.last).as_secs_f64() * 1000.0;
        let average = self
            .own_ms
            .map_or(own_ms, |average| average + SMOOTH * (own_ms - average));
        self.own_ms = Some(average);
        let mut fallback = Duration::ZERO;
        if average < UNPACED * period_ms {
            let due = self.last + period;
            let now = Instant::now();
            if due > now {
                std::thread::sleep(due - now);
                if profile {
                    fallback = now.elapsed();
                }
            }
        }
        self.last = Instant::now();
        Refresh {
            at_ms: (self.last - self.started).as_secs_f64() * 1000.0,
            fence: if profile {
                completed - started
            } else {
                Duration::ZERO
            },
            fallback,
            fence_cycles,
        }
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
