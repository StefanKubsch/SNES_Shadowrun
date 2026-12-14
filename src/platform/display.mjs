// Screen brightness and fades on the SNES picture (presentation layer,
// docs/READABLE-GAME.md, phase 5 palettes-and-effects).
//
// The display byte (INIDISP $2100; Book I, book1_text.pdf PDF 115, 2-27-1) holds the
// brightness in bits 0-3 (16 levels) and the forced blank in bit 7. Brightness 0 is
// black but no forced blank. The game screen keeps the byte in the platform's display
// shadow, which the game NMI copies to the register; this module is
// the only one that reads or writes its bits.
import {
  INIDISP_BRIGHTNESS_MASK,
  INIDISP_FORCED_BLANK,
  MAX_BRIGHTNESS,
} from '../constants/ppu.mjs';
import { BYTE_BITS, BYTE_MASK } from '../constants/bits.mjs';
import { STAT77, STAT78_PAL } from '../constants/hardware-registers.mjs';
import { screenShadows, setScreenShadow } from './screen-shadows.mjs';

/** The brightest level; levels run from 0 (black) to 15. */
export const FULL_BRIGHTNESS = MAX_BRIGHTNESS;

// Turn the screen off (forced blank).
export function turnScreenOff(video) {
  video.setDisplay(INIDISP_FORCED_BLANK);
}
// Show the screen at a brightness level; level 0 turns it off.
export function showBrightness(video, level) {
  video.setDisplay(level === 0 ? INIDISP_FORCED_BLANK : level);
}

// From black to full brightness: levels 0 to 15, each after a frame (lifted from 81:EEDD).
// wait() is the frame wait of the caller's sequence (a generator that ends after the
// next NMI).
export function* fadeIn(video, wait) {
  for (let level = 0; level <= MAX_BRIGHTNESS; level++) {
    yield* wait();
    yield () => video.setDisplay(level);
  }
}
// From full brightness to black: levels 15 to 0, each after a frame, then the screen
// off (81:EEF1).
export function* fadeOut(video, wait) {
  for (let level = MAX_BRIGHTNESS; level >= 0; level--) {
    yield* wait();
    yield () => video.setDisplay(level);
  }
  yield () => turnScreenOff(video);
}

// Replace the whole display shadow with forced blank.
export function setGameScreenOff(wram) {
  setScreenShadow(wram, 'brightness', INIDISP_FORCED_BLANK);
}
// One brightness step of the game screen's shadow: darker (out) or brighter, which also
// ends the forced blank (81:B0D1). Returns false, leaving the shadow, when it is already
// at level 0 (out) or 15.
export function stepGameBrightness(wram, out) {
  const { brightness } = screenShadows(wram),
    shadow = brightness[0],
    display = shadow & BYTE_MASK,
    level = display & INIDISP_BRIGHTNESS_MASK;
  if (out ? level === 0 : level === MAX_BRIGHTNESS) return false;
  const value = out ? display - 1 : (display + 1) & BYTE_MASK & ~INIDISP_FORCED_BLANK;
  brightness[0] = (shadow & ~BYTE_MASK) | value;
  return true;
}

// Whether the picture is PAL (50 Hz): STAT78 bit 4 (Book I PDF 137, 2-27-23), read as
// the high byte of a word read from STAT77 at the caller's original site.
export function isPalPicture(port, site) {
  return (port.read(STAT77, 2, site) & (STAT78_PAL << BYTE_BITS)) !== 0;
}
