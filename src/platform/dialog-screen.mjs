// The dialog's screen effects on the SNES picture (presentation layer,
// docs/READABLE-GAME.md; lifted from 81:886A and the dialog close 80:92C5).
//
// Clearing the colour effect is in src/platform/colour-effects.mjs. Hiding the portraits
// sets the sprite sizes and name base back (OBJSEL 0). Restoring the font sends the two
// font blocks 8D:FB78 and 8D:FD78 (40 bytes each) to VRAM words 0000 and 0100, where the
// portraits lay.
import { sceneRuntime } from '../system/scene-runtime.mjs';
import { videoOf } from '../video/picture-video.mjs';
import { clearColourEffect as clearEffect } from './colour-effects.mjs';

// The font blocks: VRAM word address and source.
const FONT_BLOCKS = Object.freeze([
    [0, 0x8dfb78],
    [0x100, 0x8dfd78],
  ]),
  FONT_BYTES = 0x40;

const video = (h) => videoOf(sceneRuntime(h).port);

// Clear the colour effect: a black fixed colour and no colour math.
export function clearColourEffect(h) {
  clearEffect(video(h));
}

// Take the portraits' sprite setting back.
export function hidePortraits(h) {
  video(h).setObjectSelect(0);
}

// Put the font back where the portraits lay.
export function restoreFont(h) {
  for (const [vram, source] of FONT_BLOCKS) video(h).sendToVram(source, FONT_BYTES, vram);
}
