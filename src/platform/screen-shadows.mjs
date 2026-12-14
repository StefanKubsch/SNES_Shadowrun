// The game NMI's layer and program shadows: the words it copies to TM (main screen
// layers), TS (sub screen layers), TMW (window masking on the main screen) and HDMAEN
// (the H-DMA channels) after its jobs (80:C188; Book I 2-27, the
// registers 212C to 212E and 420C). The platform owns their storage: this owner is
// registered in the state owner registry (src/state/state-owners.mjs), so the byte
// boundary and the diagnostic projection (tools/to-wram.mjs) find their bytes at the
// original addresses. The display word joins them here (INIDISP low byte; Book I
// PDF 115, 2-27-1); fade progression stays game state (frontend.mjs).
import { workOwner } from '../state/work-owner.mjs';
import { BYTE_MASK } from '../constants/bits.mjs';

export const DISPLAY_SHADOW = 0x1bc;
const MAIN_LAYERS_SHADOW = 0x1be,
  SUB_LAYERS_SHADOW = 0x1c0;
export const WINDOW_LAYERS_SHADOW = 0x1c2;
export const PROGRAMS_SHADOW = 0x1c4;
const WORD = Object.freeze({ count: 1, bytes: 2 });
export const SCREEN_SHADOW_FIELDS = Object.freeze({
  brightness: WORD,
  mainLayers: WORD,
  subLayers: WORD,
  windowLayers: WORD,
  programs: WORD,
});
const owner = workOwner(
  SCREEN_SHADOW_FIELDS,
  Object.freeze({
    brightness: DISPLAY_SHADOW,
    mainLayers: MAIN_LAYERS_SHADOW,
    subLayers: SUB_LAYERS_SHADOW,
    windowLayers: WINDOW_LAYERS_SHADOW,
    programs: PROGRAMS_SHADOW,
  }),
);
export const detachScreenShadows = owner.detach,
  screenShadows = owner.table;
// The registry entry (src/state/state-owners.mjs).
export const SCREEN_SHADOW_OWNER = Object.freeze({ name: 'screenShadows', ...owner });

// The whole shadow word.
export const screenShadow = (wram, name) => owner.table(wram)[name][0];
export function setScreenShadow(wram, name, value) {
  owner.table(wram)[name][0] = value;
}

// Each output can affect the next setting, so read each byte at its own write.
export function sendScreenShadows(wram, video) {
  const shadows = screenShadows(wram);
  video.setDisplay(shadows.brightness[0] & BYTE_MASK);
  video.setMainLayers(shadows.mainLayers[0] & BYTE_MASK);
  video.setSubLayers(shadows.subLayers[0] & BYTE_MASK);
  video.setMainWindowLayers(shadows.windowLayers[0] & BYTE_MASK);
  video.enableHdma(shadows.programs[0] & BYTE_MASK);
}

const CLEARED_SHADOWS = Object.freeze(['mainLayers', 'subLayers', 'windowLayers', 'programs']);

// No layers on either screen, no window masking and no H-DMA channel (81:B064).
export function clearScreenShadows(wram) {
  const shadows = screenShadows(wram);
  for (const name of CLEARED_SHADOWS) shadows[name][0] = 0;
}
