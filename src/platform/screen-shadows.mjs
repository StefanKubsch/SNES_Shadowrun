// The game NMI's layer and program shadows: the words it copies to TM (main screen
// layers), TS (sub screen layers), TMW (window masking on the main screen) and HDMAEN
// (the H-DMA channels) after its jobs (80:C188, frame-uploads.mjs; Book I 2-27, the
// registers 212C to 212E and 420C). The platform owns their storage: this owner is
// registered in the state owner registry (src/state/state-owners.mjs), so the byte
// boundary and the diagnostic projection (tools/to-wram.mjs) find their bytes at the
// original addresses. The brightness and its fade stay game state (frontend.mjs).
import { workOwner } from '../state/work-owner.mjs';
import { BYTE_MASK } from '../constants/bits.mjs';

const MAIN_LAYERS_SHADOW = 0x1be,
  SUB_LAYERS_SHADOW = 0x1c0;
export const WINDOW_LAYERS_SHADOW = 0x1c2;
export const PROGRAMS_SHADOW = 0x1c4;
const WORD = Object.freeze({ count: 1, bytes: 2 });
export const SCREEN_SHADOW_FIELDS = Object.freeze({
  mainLayers: WORD,
  subLayers: WORD,
  windowLayers: WORD,
  programs: WORD,
});
const owner = workOwner(
  SCREEN_SHADOW_FIELDS,
  Object.freeze({
    mainLayers: MAIN_LAYERS_SHADOW,
    subLayers: SUB_LAYERS_SHADOW,
    windowLayers: WINDOW_LAYERS_SHADOW,
    programs: PROGRAMS_SHADOW,
  }),
);
export const detachScreenShadows = owner.detach;
// The registry entry (src/state/state-owners.mjs).
export const SCREEN_SHADOW_OWNER = Object.freeze({ name: 'screenShadows', ...owner });

// The shadow's low byte (the register value) and the whole word.
export const screenShadow = (wram, name) => owner.table(wram)[name][0];
export function setScreenShadow(wram, name, value) {
  owner.table(wram)[name][0] = value;
}
export const screenShadowByte = (wram, name) => screenShadow(wram, name) & BYTE_MASK;

// No layers on either screen, no window masking and no H-DMA channel (81:B064).
export function clearScreenShadows(wram) {
  for (const name of Object.keys(SCREEN_SHADOW_FIELDS)) setScreenShadow(wram, name, 0);
}
