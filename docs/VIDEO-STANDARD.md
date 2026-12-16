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
  positions earlier on a PAL console.
- The title's end values follow the picture rate (user request 2026-12-09: the
  music should fit the intro at both rates, as on the European cartridge at
  50 Hz and the US cartridge at 60 Hz). The European cartridge compares the
  position with 4D10 and 6000 (81:D7D5, 81:D7E5). The US cartridge runs the
  same code at 81:D792/81:D7A2 with 6510 and 7800 (local, ignored input
  `Shadowrun (U).smc` with a 512-byte header, SHA-256 a7c550c800d7...61b006). With the PAL flag
  the port takes the European values, without it the US values. Without input
  the start menu waits at picture 3274 (50 Hz) or 3442 (60 Hz; 3302 with the
  European values).
- Evidence (Mesen2 2.2.1, no input, 6000 frames, writes to INIDISP and APUIO1):
  the European cartridge forced to NTSC runs one to one with the US cartridge up
  to the title, then 120 frames earlier. Patched with 6510/7800 it matches the US
  cartridge to within one frame over all 6000 frames, so these two values are
  the only timing difference of the attract sequence. The title waits for music
  beats (APUIO2 counts 2, 3, 0 per beat: 100 frames at 50 Hz, 121 at 60 Hz);
  after the third view the European cartridge ends three beats later at 50 Hz
  (302 frames), the US cartridge three beats later at 60 Hz (363), the European
  values at 60 Hz only two (242), a beat before the music's phrase ends. The
  native port at 60 Hz now takes 364 pictures.
- Everything else runs per picture, so the game runs about 20 % faster at
  60 Hz, as fast as the NTSC version. Differences after the attract sequence
  (in play) are not compared; no other PAL check is known in the code.

## Pauses of the attract sequence (user report 2026-12-09)

The prologue runs 980 pictures at either rate, so it ends earlier in the music
at 60 Hz. Both cartridges absorb that in a black pause before the city: they load
the intro screen with the NMI disabled (15,228,846 master clocks, 0.716 s at
50 Hz, 0.709 s at 60 Hz; Mesen2 2.2.1) and then wait for the next beat of the
title song. Mesen2 shows 37 black frames for the European cartridge at 50 Hz and
94 (US) or 97 (European) at 60 Hz. Sound-processor timer pulses since the song
start agree to the pulse at that beat poll: 3469 at 50 Hz, 2908 at 60 Hz.

The port lacked the pause in two ways, now corrected:

- The lag-free model ran the loading pass at once, so at 60 Hz it met the beat a
  whole bar early and did not wait at all. `LagFreeFrames.elapse` now plays the
  measured master clocks as audio time with the NMI disabled (title.mjs,
  `INTRO_SETUP_MASTER_CLOCKS`, converted with the standard's `masterHz`).
- Audio time without an NMI reached the page as one block with the next picture;
  the page showed no pause and its sample queue dropped all but 160 ms of it, so
  the music jumped. The frame model now reports each picture period of such time
  (`onIdle`); LiveGame draws the current picture (forced blank: black) and the
  worker sends it with that period's audio. Golden traces and recordings have no
  such pictures; they count NMIs only.

The black pause before the prologue (user report 2026-12-09, at 60 Hz) has the same
cause. With the NMI disabled, the title cycle uploads the title's sound directory
(80:A18C to 81:DDDB, 20,901,722 master clocks at 50 Hz and 21,094,598 at 60 Hz,
0.982 s at both rates because the sound driver sets the pace). The prologue then
unpacks its font and text (81:DDDB to the NMI enable at 81:EB84, 7,964,934 and
8,037,276 master clocks, 0.374 s). Both now elapse as idle pictures
(`TITLE_SOUND_UPLOAD_MASTER_CLOCKS` in title-cycle.mjs,
`PROLOGUE_SETUP_MASTER_CLOCKS` in title.mjs). Black pictures before the scroll text:
177 for the European cartridge at 50 Hz and 192 for the US cartridge at 60 Hz in Mesen2,
178 and 191 for the port (was 111 at both rates).

## Title song arrangement (user report 2026-12-09)

At 60 Hz the port played the title song as the European cartridge does, one bar
longer per section than the US cartridge, so the beat after the prologue repeated
five times instead of four. Both cartridges carry the same song bytes for the
title song (song 1 of the title directory) apart from its track lists; Mesen2 2.2.1
ARAM dumps after the title upload show the US lists three entries shorter in every
track (mostly rest bars of 384 steps, in tracks 2 and 5 one repeated pattern pair),
and two patterns of track 1 release their held note earlier (w 67 and w 73 instead of
w 103, same length). The tempo list, header volumes, instruments and songs 2 and 3
are the same. The US sound driver is a different build (other variable addresses,
other code in places); its title song timing agrees with the European driver: timer
pulses at the beat polls are the same at 60 Hz.

At 60 Hz the title directory's base list now goes to the driver with the US track
lists (src/platform/audio/title-arrangement.mjs, applied by loadSoundDirectory); the lists and
the two patterns fit in the European lists' space before the tempo list. The rate
at the load counts: the title cycle loads the directory at its start, after the
attract play and after the credits. Measured result: every voice of the port keys on
within three pictures of the US cartridge through the whole title at 60 Hz, and
within three of the European cartridge at 50 Hz (unchanged).

Remaining difference: the originals have about 11 to 13 lag frames during the pan,
so the port fades the city out about 0.2 s earlier and waits that much longer for
the same final beat (pause before the start menu: 104/89 port pictures against
92 European at 50 Hz and 75 US at 60 Hz). The start menu itself appears on the
same beat. The pause before the attract play after the start menu (original
about 2.4 to 2.8 s, port 0.2 s) is a loading pass outside the title song and not
modelled.

## Realization

- [video-standard.mjs](../src/constants/video-standard.mjs): both standards with
  picture period, sample pairs per picture and PAL flag.
- Game: `LiveGame.setVideoStandard` sets the PAL flag of the lag-free frames
  ([frame-events.mjs](../src/vm/frame-events.mjs)) and the APU's samples per
  frame; [apu.mjs](../src/platform/audio/apu.mjs) carries the fraction from picture to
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

## Morgue intro at 60 Hz (user report 2026-12-09, kept)

The intro song (song 3 of the title directory) has the same bytes in both cartridges,
and the intro scene counts the same 300 frames. Its new music section after Jake
falls out of the drawer is part of the song, not a command of the scene, so at 60 Hz
it comes later after the fall: 2.4 s on the European cartridge at 50 Hz and 6.4 s
on the US cartridge at 60 Hz (Mesen2 2.2.1), 2.6 s and 6.6 s in the port. The port
follows the cartridges; user decision 2026-12-09: no change.
