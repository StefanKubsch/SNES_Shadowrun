//! The game clock: the game runs at its own picture rate (user decision 2026-12-17), not
//! at the display's. A clock thread advances the shared "shown" word (shared.rs) once
//! per game picture, NTSC 60.0988 Hz or PAL 50.007 Hz as js/display.mjs sets it; the
//! unchanged worker computes until it is LEAD pictures ahead of that word
//! (game-worker.mjs). The sound goes from the game thread straight to the audio
//! thread (audio.rs). At each refresh the display shows the newest picture up to
//! PRESENT_AHEAD past the clock (`presentable`, main.rs): the worker was allowed to
//! compute that picture a whole tick earlier, so it is ready however long the
//! computation took, and the pictures shown follow the clock, not their arrival.
//! On a display whose rate differs from the game's, a picture is dropped or repeated
//! now and then; the sound and the game's own timing stay steady.
//!
//! When the display's refresh period is within LOCK_TOLERANCE of the game's picture
//! period (NTSC 60.0988 Hz on a 60 Hz display), the clock follows the display's
//! refreshes like a phase-locked loop: its period becomes the measured refresh
//! period, gently corrected so that each tick falls midway between two refreshes
//! (TARGET_PHASE), as far as possible from both.
//! Without that, ticks and refreshes nearly coincide, and the slightest jitter took
//! zero or two pictures at a refresh many times a second (measured 2026-12-17).
//! The correction changes the period by at most MAX_CORRECTION and follows the
//! refreshes over about a second, so a single late refresh does not move the clock.
//! The game then runs at the display's rate, as the former display pacing did, and
//! the worklet's rate control follows the sound device.
//!
//! The clock never runs more than AHEAD pictures beyond those the worker has
//! delivered, so a stalled worker catches up by a few pictures at most instead of
//! racing. The menu, pause and a minimised window hold the clock; it restarts from
//! the time it resumes.

use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, AtomicI32, AtomicU64, Ordering};
use std::time::{Duration, Instant};

use crate::shared;

// The worker's pictures, counted by the game thread (game.rs frame).
static PRODUCED: AtomicI32 = AtomicI32::new(0);
// The game picture period in nanoseconds; 0 before display.mjs sets it.
static PERIOD_NS: AtomicU64 = AtomicU64::new(0);
static HELD: AtomicBool = AtomicBool::new(false);

// Clock ticks beyond the delivered pictures, and pictures shown beyond the ticks
// (less than the worker's LEAD of 2, so the picture was computed a tick earlier).
const AHEAD: i32 = 2;
const PRESENT_AHEAD: i32 = 1;
static TICKS: AtomicI32 = AtomicI32::new(0);
// The wait while the clock is held or not yet set, and the lateness after which the
// schedule restarts from now instead of catching up.
const IDLE: Duration = Duration::from_millis(2);
const RESYNC_PICTURES: u32 = 8;
// The phase lock: the largest relative difference between refresh and picture period
// that locks, the correction per unit of phase error (phase in refresh periods), its
// limit, and the smoothing of the measured refresh period with the interval range it
// accepts (relative to the current estimate).
const LOCK_TOLERANCE: f64 = 0.01;
const TARGET_PHASE: f64 = 0.5;
const PHASE_GAIN: f64 = 0.02;
const MAX_CORRECTION: f64 = 0.005;
const PERIOD_SMOOTH: f64 = 0.02;
const INTERVAL_RANGE: (f64, f64) = (0.8, 1.2);

// The display's refreshes as the display thread reports them (main.rs).
struct Refreshes {
    last: Option<Instant>,
    // The smoothed refresh period in seconds.
    period: Option<f64>,
}
static REFRESHES: Mutex<Refreshes> = Mutex::new(Refreshes {
    last: None,
    period: None,
});

/// A picture delivered by the worker.
pub fn produced() {
    PRODUCED.fetch_add(1, Ordering::SeqCst);
}

/// The number of pictures the display may have shown so far (main.rs).
pub fn presentable() -> i32 {
    TICKS.load(Ordering::SeqCst) + PRESENT_AHEAD
}

/// Sets the game's picture period in milliseconds (display.mjs, the effective standard).
pub fn set_period_ms(ms: f64) {
    if ms.is_finite() && ms > 0.0 {
        PERIOD_NS.store((ms * 1e6) as u64, Ordering::SeqCst);
    }
}

/// Holds the clock (menu, pause, minimised window) or lets it run.
pub fn hold(held: bool) {
    HELD.store(held, Ordering::SeqCst);
    if held {
        REFRESHES.lock().unwrap().last = None;
    }
}

/// The time of a display refresh (the executed swap, vsync.rs) and the display mode's
/// rate in Hz (0 when unknown). The mode's rate is the period where known: in a
/// window the compositor returns swaps irregularly, and their measured intervals
/// averaged up to 1.5 % short (2026-12-17).
pub fn refreshed(at: Instant, display_hz: f64) {
    let mut refreshes = REFRESHES.lock().unwrap();
    if display_hz > 0.0 {
        refreshes.period = Some(1.0 / display_hz);
    } else if let Some(last) = refreshes.last {
        let interval = (at - last).as_secs_f64();
        refreshes.period = match refreshes.period {
            None => Some(interval),
            Some(period)
                if interval > INTERVAL_RANGE.0 * period && interval < INTERVAL_RANGE.1 * period =>
            {
                Some(period + PERIOD_SMOOTH * (interval - period))
            }
            // A missed or doubled refresh says nothing about the period.
            keep => keep,
        };
    }
    refreshes.last = Some(at);
}

// The period of the next tick at `tick`: the locked, phase-corrected refresh period,
// or the game's own.
fn next_period(game: Duration, tick: Instant) -> Duration {
    let refreshes = REFRESHES.lock().unwrap();
    let (Some(last), Some(period)) = (refreshes.last, refreshes.period) else {
        return game;
    };
    let game_s = game.as_secs_f64();
    if ((period - game_s) / game_s).abs() > LOCK_TOLERANCE || tick < last {
        return game;
    }
    // The tick's phase within the refresh period and its error against the target,
    // wrapped to half a period either side.
    let phase = ((tick - last).as_secs_f64() / period).fract();
    let error = (phase - TARGET_PHASE + 0.5).rem_euclid(1.0) - 0.5;
    let correction = (PHASE_GAIN * error).clamp(-MAX_CORRECTION, MAX_CORRECTION);
    Duration::from_secs_f64(period * (1.0 - correction))
}

/// Starts the clock thread.
pub fn start() {
    std::thread::Builder::new()
        .name("game clock".into())
        .spawn(run)
        .expect("game clock thread");
}

fn run() {
    let mut ticks: i32 = 0;
    let mut next: Option<Instant> = None;
    loop {
        let period_ns = PERIOD_NS.load(Ordering::SeqCst);
        if period_ns == 0 || HELD.load(Ordering::SeqCst) || !shared::is_bound() {
            next = None;
            std::thread::sleep(IDLE);
            continue;
        }
        let period = Duration::from_nanos(period_ns);
        let now = Instant::now();
        let due = match next {
            Some(due) if now.saturating_duration_since(due) < period * RESYNC_PICTURES => due,
            _ => now,
        };
        if due > now {
            std::thread::sleep(due - now);
        }
        next = Some(due + next_period(period, due));
        let limit = PRODUCED.load(Ordering::SeqCst) + AHEAD;
        if ticks < limit {
            ticks += 1;
            TICKS.store(ticks, Ordering::SeqCst);
            shared::store(shared::SHOWN, ticks);
        }
    }
}
