// Picture pacing for the 50 Hz PAL game on the page's display (the same applies to
// the 60.1 Hz picture of the 50/60 Hz switch, with its own period).
//
// On a display whose refresh rate is a whole multiple n of 50 Hz (50, 100,
// 150 Hz ...), each game picture is shown for exactly n refreshes: the pacer
// counts display refreshes instead of reading the wall clock, so every picture
// stays on screen equally long and scrolling moves evenly. On any other rate
// (for example 60 Hz) a picture is due every 20 ms of wall-clock time as
// before; there some pictures necessarily stay one refresh longer than others.
//
// The refresh period is measured from requestAnimationFrame timestamps: the
// median of recent intervals classifies missed refreshes (an interval of about
// two periods counts as two), and the period is the window's total time over
// its refresh count, which averages out timestamp coarsening (performance.now
// may be rounded to 0.1 ms). A lock needs the period within LOCK_TOLERANCE of
// 20 ms / n and is kept within RELEASE_TOLERANCE. Both stay inside the audio
// rate control's range (sample-queue.mjs), which follows the display clock while
// locked. The game then runs at the display's actual rate (for example
// 49.99 Hz instead of 50 Hz), as a real console follows its own crystal.
const FRAME_MS = 20;
// Intervals in the measuring window, and the fewest before a lock decision.
const WINDOW = 120,
  MIN_INTERVALS = 60;
// Intervals above this are pauses or a hidden page, not refreshes.
const MAX_INTERVAL_MS = 100;
// Relative period deviations for taking and for keeping a lock.
export const LOCK_TOLERANCE = 0.004,
  RELEASE_TOLERANCE = 0.005;
// The highest refresh multiple of 50 Hz that is locked (400 Hz).
const MAX_MULTIPLE = 8;

export class FramePacer {
  constructor(frameMs = FRAME_MS) {
    this.frameMs = frameMs;
    this.intervals = [];
    this.last = null;
    // Locked: refreshes per picture (0 when unlocked) and the counted refreshes.
    this.multiple = 0;
    this.refreshes = 0;
    // Wall-clock origin of the unlocked schedule: picture k is due at start + k * frameMs.
    this.start = 0;
    this.periodMs = null;
  }

  // Restart the schedule so that the next picture after the shown ones is due
  // one picture period from now (start, pause, stall). The next timestamp only
  // sets the baseline; the interval across the interruption is not measured.
  reset(now, shown) {
    this.start = now - shown * this.frameMs;
    this.refreshes = shown * this.multiple;
    this.last = null;
  }

  // A new picture period (the console's 50/60 Hz switch): the schedule restarts
  // from the shown pictures, and the lock is decided again from the measured
  // refresh period at the next frame.
  setFrameMs(frameMs, now, shown) {
    this.frameMs = frameMs;
    this.multiple = 0;
    this.reset(now, shown);
  }

  // Pictures due at this animation frame (timestamp now), given the number of
  // pictures shown so far. Zero or negative means none.
  due(now, shown) {
    if (this.last !== null) {
      const interval = now - this.last;
      // Count the refreshes since the last frame under the current lock, missed
      // ones included (the caller resynchronises when far behind); then measure.
      if (interval > 0 && this.multiple)
        this.refreshes += Math.max(1, Math.round(interval / this.periodMs));
      if (interval > 0 && interval <= MAX_INTERVAL_MS) {
        this.intervals.push(interval);
        if (this.intervals.length > WINDOW) this.intervals.shift();
        this.measure(now);
      }
    }
    this.last = now;
    return this.multiple
      ? Math.floor(this.refreshes / this.multiple) - shown
      : Math.floor((now - this.start) / this.frameMs) - shown;
  }

  // Display refresh rate in Hz, or null before enough intervals were measured.
  get refreshHz() {
    return this.periodMs ? 1000 / this.periodMs : null; // magic-number-ok: ms per second
  }

  measure(now) {
    if (this.intervals.length < MIN_INTERVALS) return;
    this.periodMs = refreshPeriod(this.intervals);
    const locked = lockMultiple(
      this.frameMs,
      this.periodMs,
      this.multiple ? RELEASE_TOLERANCE : LOCK_TOLERANCE,
    );
    if (locked === this.multiple) return;
    // Switch without moving the schedule: carry the elapsed picture time over.
    const progress = this.multiple
      ? this.refreshes / this.multiple
      : (now - this.start) / this.frameMs;
    this.multiple = locked;
    if (locked) this.refreshes = Math.floor(progress * locked);
    else this.start = now - progress * this.frameMs;
  }
}

// The refresh period from frame intervals: the median classifies missed refreshes (an
// interval of about two periods counts as two), and the period is the total time over
// the refresh count, which averages out timestamp coarsening.
export function refreshPeriod(intervals) {
  const sorted = [...intervals].sort((a, b) => a - b);
  const median = sorted[sorted.length >> 1];
  let total = 0,
    count = 0;
  for (const interval of intervals) {
    total += interval;
    count += Math.max(1, Math.round(interval / median));
  }
  return total / count;
}

// Refreshes per picture when pictures of pictureMs lock to a refresh period, else 0.
export function lockMultiple(pictureMs, periodMs, tolerance = LOCK_TOLERANCE) {
  const multiple = Math.round(pictureMs / periodMs);
  const deviation = Math.abs(pictureMs / (multiple * periodMs) - 1);
  return multiple >= 1 && multiple <= MAX_MULTIPLE && deviation <= tolerance ? multiple : 0;
}

// The video standard for a display (user decision 2026-12-05): the game plays best at
// 60 Hz, so the 50/60 Hz switch selects 60 Hz unless only 50 Hz pictures lock to the
// display (50, 100, 150, 200 Hz ...). Displays where neither locks (75, 144, 165 Hz,
// variable refresh) also get 60 Hz. ntscMs and palMs are the two picture periods.
export function detectedStandard(periodMs, ntscMs, palMs) {
  if (lockMultiple(ntscMs, periodMs)) return 'ntsc';
  return lockMultiple(palMs, periodMs) ? 'pal' : 'ntsc';
}

// Measure the display's refresh period over frames animation frames; resolves the period
// in ms. raf defaults to requestAnimationFrame (tests pass their own clock).
export function measureRefresh(
  frames = MIN_INTERVALS + 30,
  raf = globalThis.requestAnimationFrame,
) {
  return new Promise((resolve) => {
    const intervals = [];
    let last = null;
    const step = (now) => {
      if (last !== null) {
        const interval = now - last;
        if (interval > 0 && interval <= MAX_INTERVAL_MS) intervals.push(interval);
      }
      last = now;
      if (intervals.length >= frames) resolve(refreshPeriod(intervals));
      else raf(step);
    };
    raf(step);
  });
}
