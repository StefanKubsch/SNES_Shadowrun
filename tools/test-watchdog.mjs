// A stall watchdog for test processes, preloaded with `--import` by every test runner
// (TEST_WATCHDOG_ARGS). node --test's per-test timeout only fires when the test thread
// returns to the event loop, so a synchronous endless loop would block a whole run.
// The main thread beats a shared counter once per second; a worker thread, which keeps
// running while the main thread is blocked, writes a diagnostic straight to stderr and
// ends the process when the beat stops for SNES_TEST_STALL_SECONDS (default 300; 0 turns
// the watchdog off). The runner then reports the file as failed instead of waiting.
import { Worker } from 'node:worker_threads';

export const TEST_WATCHDOG_ARGS = Object.freeze(['--import', import.meta.url]);

const DEFAULT_STALL_SECONDS = 300,
  MS_PER_SECOND = 1000,
  BEAT_MS = MS_PER_SECOND,
  CHECK_MS = 5000;
const stallSeconds = Number(process.env.SNES_TEST_STALL_SECONDS ?? DEFAULT_STALL_SECONDS),
  stallMs = stallSeconds * MS_PER_SECOND;

if (stallSeconds > 0 && process.env.NODE_TEST_CONTEXT) {
  const beat = new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT));
  setInterval(() => Atomics.add(beat, 0, 1), BEAT_MS).unref();
  const worker = new Worker(
    `const { workerData: { beat, stallMs, checkMs, file } } = require('node:worker_threads');
     const { writeSync } = require('node:fs');
     let last = Atomics.load(beat, 0), since = Date.now();
     setInterval(() => {
       const now = Atomics.load(beat, 0);
       if (now !== last) { last = now; since = Date.now(); return; }
       if (Date.now() - since < stallMs) return;
       writeSync(2, '\\n# test watchdog: ' + file + ' blocked its main thread for over ' +
         Math.round(stallMs / 1000) + ' s (synchronous endless loop?); process ended.\\n');
       process.kill(process.pid, 'SIGKILL');
     }, checkMs);`,
    {
      eval: true,
      workerData: {
        beat,
        stallMs,
        checkMs: Math.min(CHECK_MS, stallMs),
        file: process.argv[1] ?? '(unknown file)',
      },
    },
  );
  worker.unref();
}
