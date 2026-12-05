# 50/60 Hz switch

User decision 2026-12-04: the PAL console may carry a 50/60 Hz switch with a
second oscillator (a dual-frequency oscillator mod). This replaces the earlier
decision of the same day to stay strictly PAL.

User decision 2026-12-05: the game plays best at 60 Hz, so the choice is automatic
by default. **Options → Graphics** ("Picture rate") cycles automatic, 50 Hz and
60 Hz; the choice is stored in the browser (`shadowrun.video.2`) and changes a
running game at once. Automatic measures the display at load (about 90 animation
frames, the pacer's estimator `refreshPeriod`) and selects 60 Hz unless only the
50 Hz picture locks to the display (`detectedStandard` in
[frame-pacing.mjs](../src/browser/frame-pacing.mjs)):

| Display                              | Automatic choice |
| ------------------------------------ | ---------------- |
| 60, 120, 180, 240 Hz (also 59.94 Hz) | 60 Hz            |
| 50, 100, 150, 200 Hz                 | 50 Hz            |
| 300 Hz (both lock)                   | 60 Hz            |
| 75, 144, 165 Hz, variable refresh    | 60 Hz            |

Until the measurement ends the page assumes 60 Hz; the canvas reports
`data-detected-hz`, `data-video` and `data-video-choice`.

H.SIZE and V.SIZE are controls in units of the 50 Hz factory picture (user
decision 2026-12-05): the same value gives the same picture size on the screen in
both modes, so slider travel, the preset (100% / 110%), the full-screen limits
(113.8% / 135.3%) and the bezel opening limits are identical. The renderer converts
a control into the deflection of the current raster (`crt.deflection`); the
240-line raster receives 240/288 of the vertical control. Render targets and
kernel margins are sized for `MIN_RASTER_DEFLECTION` (0.75 = 0.9 * 240 / 288).

## Hardware premise

| Mode            | Master clock                  | Picture                          | Rate      | PAL flag |
| --------------- | ----------------------------- | -------------------------------- | --------- | -------- |
| 50 Hz (default) | 21.28137 MHz (PAL)            | 312 lines, nominal 20 ms         | 50 Hz     | 1        |
| 60 Hz (switch)  | 315/88 \* 6 MHz = 21.4773 MHz | 262 lines, 357366 clocks average | 60.099 Hz | 0        |

- The switch sets the PPU to NTSC timing; the second oscillator supplies the
  NTSC master clock. Without it (switch only) the PAL clock over 262 lines
  would give 59.55 Hz; the user chose the dual-oscillator variant, which
  locks to 60 Hz displays.
- NTSC non-interlaced timing: 262 lines of 1364 master clocks, every second
  picture one line 4 clocks shorter (fullsnes, SNES Timing H/V Counters), so
  357366 clocks per picture on average.
- The model keeps PAL at its nominal 50 Hz (exactly 20 ms and 640 sample pairs),
  as before; the exact 50.007 Hz is not used, so the golden traces are unchanged.
- The APU has its own oscillator in both modes; the DSP stays at 32 kHz.
- STAT78 bit 4 (Book I PDF 137, printed 2-27-23) reports the PPU's PAL mode.
  Shadowrun reads it at one place: the title (81:D7DA, `title.mjs`) ends 0200
  positions earlier on a PAL console. At 60 Hz it reads 0 and plays the title
  in full length, as on an NTSC console: without input the start menu waits
  at picture 3302 instead of 3274.
- Everything else runs per picture, so the game runs about 20 % faster at
  60 Hz, as fast as the NTSC version. Whether the European cartridge behaves
  exactly like the NTSC one elsewhere is not established; no other PAL check
  is known in the code.

## Realization

- [video-standard.mjs](../src/constants/video-standard.mjs): both standards with
  picture period, sample pairs per picture and PAL flag.
- Game: `LiveGame.setVideoStandard` sets the PAL flag of the lag-free frames
  ([frame-events.mjs](../src/vm/frame-events.mjs)) and the APU's samples per
  frame; [apu.mjs](../src/apu/apu.mjs) carries the fraction from picture to
  picture (532 or 533 pairs, never more than one pair from the exact time).
- Worker: the page's `video` command applies at the next picture (LiveGame
  `onPicture`, before that picture's audio time), because the game reads no pad
  before picture 394 and the page switches its pacing at once. A recording stores
  its starting standard in `video` and each switch as `[picture, standard]` in
  `videoSwitches` (missing in older files: PAL, none); the pad-read events
  `video-pal`/`video-ntsc` of 2026-12-04 recordings still replay.
- Page: the picture pacer takes the new period
  ([frame-pacing.mjs](../src/browser/frame-pacing.mjs) `setFrameMs`); 16.639 ms
  pictures lock to 60 Hz displays (0.16 % deviation) and the audio rate control
  follows the display.
- CRT: [profiles.mjs](../src/crt/profiles.mjs) `SNES_PAL_RGB_60` with the NTSC
  dot clock and `NTSC_525` (BT.470-6 System M: 63.5556 us line, 10.9 us
  blanking, so 52.66 us active; 240 active lines per progressive field, a
  model of the convention like `PAL_625`). `crt.setSource` rebuilds kernels
  and targets without recompiling shaders; the cabinet surround keeps the PAL
  picture's zoom (`reference`), so the 60 Hz picture fills more of the opening
  (93 % of the raster height instead of 78 %). Pixel aspect 1.13 instead of
  1.39; the fixed-mm spot spans 0.301 instead of 0.361 line spacings.
- Browser additions that count pictures (object marker pulses, mouse gesture
  timing) run about 20 % faster at 60 Hz; their timing is not part of the
  original game.

## Tests

- [video-standard.test.mjs](../tools/video-standard.test.mjs): NTSC constants,
  drift-free audio time per picture, the title's PAL check in both modes and
  a recorded live switch that replays to the same state.
- [frame-pacing.test.mjs](../tools/frame-pacing.test.mjs): the 60 Hz picture
  locks to a 60 Hz display, also after a live switch.
- [crt-renderer.test.mjs](../tools/crt-renderer.test.mjs): a source switch
  equals a fresh renderer byte for byte, compiles no program, keeps the
  surround reference and rejects another picture size.
- [video-standard-browser.test.mjs](../tools/video-standard-browser.test.mjs):
  the real page switches a running game (640 to 532.5 pairs per picture,
  picture rate up by about 60.1/50) and keeps the choice after a reload.
