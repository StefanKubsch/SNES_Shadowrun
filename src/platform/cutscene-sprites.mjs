// The cutscene sprites on the SNES picture: the front end's sprite buffer
// into the OAM, the scene's two
// large sprites and the portrait sprite as OAM entries (Book I PDF 198, A-3).
import { sendFrontendSprites, setFrontendSpriteWord } from './sprite-buffer.mjs';
import { FRONTEND_SPRITE_SOURCE } from '../state/objects.mjs';
import {
  OAM_ENTRY_BYTES,
  OAM_HIGH_ALL_LARGE,
  OAM_NAME_BYTE,
  TILE_H_FLIP,
} from '../constants/ppu.mjs';
import { NIBBLE_MASK } from '../constants/bits.mjs';

// The portrait is OAM entry 7, character 08 with priority 3.
const PORTRAIT_ENTRY = 7 * OAM_ENTRY_BYTES,
  PORTRAIT_TILE = 0x3008;

// The cutscene sprite buffer into the OAM.
export function sendCutsceneSprites(video, wram) {
  sendFrontendSprites(video, wram, FRONTEND_SPRITE_SOURCE);
}
// Scene sprite part: its position word (X in the low byte, Y in the high byte) and its
// picture word (name and attributes).
export function setCutsceneSprite(wram, part, position, picture, mirrored) {
  setFrontendSpriteWord(wram, 'entries', part * OAM_ENTRY_BYTES, position);
  setFrontendSpriteWord(
    wram,
    'entries',
    part * OAM_ENTRY_BYTES + OAM_NAME_BYTE,
    picture ^ (mirrored ? TILE_H_FLIP : 0),
  );
}
// The scene's sprites (the first two) large.
export function setCutsceneSpritesLarge(wram) {
  setFrontendSpriteWord(wram, 'sizes', 0, OAM_HIGH_ALL_LARGE & NIBBLE_MASK);
}
// The portrait sprite at its position word.
export function setCutscenePortraitSprite(wram, position) {
  setFrontendSpriteWord(wram, 'entries', PORTRAIT_ENTRY, position);
  setFrontendSpriteWord(wram, 'entries', PORTRAIT_ENTRY + OAM_NAME_BYTE, PORTRAIT_TILE);
}
