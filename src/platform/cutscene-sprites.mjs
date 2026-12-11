// The cutscene sprites on the SNES picture: the front end's sprite buffer
// (src/state/cutscene.mjs, writeSprite and writeSizes) into the OAM, the scene's two
// large sprites and the portrait sprite as OAM entries (Book I PDF 198, A-3).
import { sendFrontendSprites } from './sprite-buffer.mjs';
import { CUTSCENE_RESOURCES } from '../state/cutscene.mjs';
import { OAM_ENTRY_BYTES, OAM_HIGH_ALL_LARGE, OAM_NAME_BYTE } from '../constants/ppu.mjs';
import { NIBBLE_MASK } from '../constants/bits.mjs';

// The portrait is OAM entry 7, character 08 with priority 3.
const PORTRAIT_ENTRY = 7 * OAM_ENTRY_BYTES,
  PORTRAIT_TILE = 0x3008;

// The cutscene sprite buffer into the OAM.
export function sendCutsceneSprites(video, wram) {
  sendFrontendSprites(video, wram, CUTSCENE_RESOURCES.spriteSource);
}
// Scene sprite part: its position word (X in the low byte, Y in the high byte) and its
// picture word (name and attributes).
export function setCutsceneSprite(state, part, position, picture) {
  state.writeSprite(part * OAM_ENTRY_BYTES, position);
  state.writeSprite(part * OAM_ENTRY_BYTES + OAM_NAME_BYTE, picture);
}
// The scene's sprites (the first two) large.
export function setCutsceneSpritesLarge(state) {
  state.writeSizes(OAM_HIGH_ALL_LARGE & NIBBLE_MASK);
}
// The portrait sprite at its position word.
export function setCutscenePortraitSprite(state, position) {
  state.writeSprite(PORTRAIT_ENTRY, position);
  state.writeSprite(PORTRAIT_ENTRY + OAM_NAME_BYTE, PORTRAIT_TILE);
}
