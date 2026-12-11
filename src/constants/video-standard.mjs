// Video standards of the PAL console with a 50/60 Hz switch (user decision
// 2026-12-04, docs/VIDEO-STANDARD.md). The switch sets the PPU to NTSC timing
// and a second oscillator supplies the NTSC master clock (dual-frequency
// oscillator mod). The game itself sees only the PAL flag (STAT78 bit 4) and
// the number of pictures per second; the APU keeps its own 32 kHz clock.
//
// PAL (the cartridge's own console): the model keeps its nominal 50 Hz picture,
// 20 ms and 640 sample pairs per picture, as before. The exact rate of
// 21.28137 MHz / (1364 * 312) is 50.007 Hz (fullsnes, SNES Timing Oscillators
// and H/V Counters).
// NTSC (switch at 60 Hz): master clock 315/88 * 6 MHz = 21.477273 MHz; 262
// lines of 1364 master clocks, one line every second frame 4 clocks shorter in
// non-interlaced mode, so 357366 clocks per picture on average: 60.0988 Hz,
// 16.639 ms and 532.456 sample pairs of the 32 kHz DSP per picture.
// masterHz turns a loading pass's master clocks into audio time (frame-events.mjs).
export const DSP_RATE_HZ = 32000;
const PAL_MASTER_HZ = 21281370,
  NTSC_MASTER_HZ = (315 / 88) * 6e6,
  NTSC_CLOCKS_PER_PICTURE = 1364 * 262 - 2;
const NTSC_PICTURE_S = NTSC_CLOCKS_PER_PICTURE / NTSC_MASTER_HZ;

export const PAL = Object.freeze({
  id: 'pal',
  hz: 50,
  pal: true,
  pictureMs: 20,
  samplesPerPicture: 640,
  masterHz: PAL_MASTER_HZ,
});
export const NTSC = Object.freeze({
  id: 'ntsc',
  hz: 1 / NTSC_PICTURE_S,
  pal: false,
  pictureMs: NTSC_PICTURE_S * 1000, // magic-number-ok: ms per second
  samplesPerPicture: NTSC_PICTURE_S * DSP_RATE_HZ,
  masterHz: NTSC_MASTER_HZ,
});
export const VIDEO_STANDARDS = Object.freeze({ pal: PAL, ntsc: NTSC });
export const videoStandard = (id) => VIDEO_STANDARDS[id] ?? PAL;
