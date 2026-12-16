// Performance of the product frame path (src/browser/game-worker.mjs without the page):
// the live game from reset over title and menu into the morgue, with picture and sound
// output per NMI. Reports milliseconds per NMI split into picture (onNmi: renderMode1Frame,
// hdmaRows), audio time (Apu.advance) and the rest (VM, natives, devices), plus heap use.
// Retained memory waits for buffer finalizers across event-loop turns.
// Usage: node --expose-gc tools/live-benchmark.mjs [nmis]
import { cartridge } from './cartridge-harness.mjs';
import { LiveGame } from '../src/video/live-game.mjs';
import { counterBytes } from '../src/platform/devices.mjs';

// The route's random counter seed and pad input (also used by crt-snapshots.mjs).
// Start on the title and in the menu, then A taps through the opening dialog, then a
// walk in a square (up, right, down, left).
export const COUNTER_SEED = 12345;
const GC_SETTLE_PASSES = 3,
  DEFAULT_NMIS = 9000,
  AUDIO_BUFFER_SAMPLES = 256,
  TIMING_DIGITS = 3,
  MS_PER_SECOND = 1000;
const INPUT = Object.freeze({
  menuStart: 3000,
  dialogStart: 3400,
  walkStart: 5200,
  menuPeriod: 150,
  dialogPeriod: 60,
  pulseWidth: 4,
  walkPeriod: 90,
  start: 0x1000,
  confirm: 0x0080,
});
const DIRECTIONS = [0x0800, 0x0100, 0x0400, 0x0200];
export const pad = (k) =>
  k >= INPUT.menuStart && k < INPUT.dialogStart
    ? k % INPUT.menuPeriod < INPUT.pulseWidth
      ? INPUT.start
      : 0
    : k >= INPUT.dialogStart && k < INPUT.walkStart
      ? k % INPUT.dialogPeriod < INPUT.pulseWidth
        ? INPUT.confirm
        : 0
      : k >= INPUT.walkStart
        ? DIRECTIONS[Math.floor(k / INPUT.walkPeriod) % DIRECTIONS.length]
        : 0;

export async function liveBenchmark(nmis = DEFAULT_NMIS) {
  globalThis.gc?.();
  const loadedMemory = process.memoryUsage();
  const game = new LiveGame(cartridge, {
    pad,
    counter: counterBytes(COUNTER_SEED),
    onFrame: () => game.sound.takeOutput(),
  });
  game.sound.enableOutput(AUDIO_BUFFER_SAMPLES);
  let audioMs = 0,
    pictureMs = 0;
  const advance = game.sound.advance.bind(game.sound),
    onNmi = game.frames.onNmi;
  game.sound.advance = (samples) => {
    const start = performance.now();
    advance(samples);
    audioMs += performance.now() - start;
  };
  game.frames.onNmi = (k) => {
    const start = performance.now();
    onNmi(k);
    pictureMs += performance.now() - start;
  };
  globalThis.gc?.();
  const heapBefore = process.memoryUsage().heapUsed,
    start = performance.now();
  while (game.nmis < nmis) game.step();
  const ms = performance.now() - start,
    n = game.nmis,
    per = (value) => +(value / n).toFixed(TIMING_DIGITS);
  globalThis.gc?.();
  if (globalThis.gc)
    for (let pass = 0; pass < GC_SETTLE_PASSES; pass++) {
      await new Promise((resolve) => setImmediate(resolve));
      globalThis.gc();
    }
  const finalMemory = process.memoryUsage();
  return {
    nmis: n,
    seconds: +(ms / MS_PER_SECOND).toFixed(2),
    msPerNmi: per(ms),
    pictureMsPerNmi: per(pictureMs),
    audioMsPerNmi: per(audioMs),
    restMsPerNmi: per(ms - pictureMs - audioMs),
    ownsGame: game.loop.ownsGame,
    loadedHeapUsedBytes: loadedMemory.heapUsed,
    heapUsedBytes: finalMemory.heapUsed,
    heapGrowthBytes: finalMemory.heapUsed - heapBefore,
    arrayBufferBytes: finalMemory.arrayBuffers,
    externalBytes: finalMemory.external,
    gcMeasured: typeof globalThis.gc === 'function',
  };
}

if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, '/')}`)
  console.log(
    JSON.stringify(await liveBenchmark(Number(process.argv[2] ?? DEFAULT_NMIS)), null, 2),
  );
