// The cutscene sprites on the SNES picture: the front end's sprite buffer
// into the OAM, the scene's two
// large sprites and the portrait sprite as OAM entries (Book I PDF 198, A-3).
import { tableAt } from '../content/table-value.mjs';
import { cutsceneState } from '../state/cutscene.mjs';
import { sendFrontendSprites, setFrontendSpriteWord } from './sprite-buffer.mjs';
import {
  OAM_ENTRY_BYTES,
  OAM_HIGH_ALL_LARGE,
  OAM_NAME_BYTE,
  TILE_H_FLIP,
} from '../constants/ppu.mjs';
import {
  BYTE_BITS,
  BYTE_MASK,
  NIBBLE_MASK,
  WORD_BITS,
  WORD_MASK,
  WORD_SIGN,
} from '../constants/bits.mjs';

// The portrait is OAM entry 7, character 08 with priority 3.
const PORTRAIT_ENTRY = 7 * OAM_ENTRY_BYTES,
  PORTRAIT_TILE = 0x3008,
  PORTRAIT_POSITION = 0x8aaf;
// Sprites 81:D4E8: two OBJ parts (scene_sprite_parts: offset word, picture word each),
// mirrored for a negative scene (X C0 - base, the H flip); both sprites large.
const SCENE_MIRROR_X = 0xc0,
  SPRITE_PARTS = 2;

const swap = (value) => ((value << BYTE_BITS) | (value >>> BYTE_BITS)) & WORD_MASK;

const mirrored = (wram) => (cutsceneState(wram).scene & WORD_SIGN) !== 0;

// The two sprites of the scene at base (X in the low byte, Y in the high byte).
export function drawCutsceneSprites(m, base) {
  const { mem, wram } = m,
    t = mem.gameContent.cinematicTables.cutscene,
    spriteMirrored = mirrored(wram);
  // Only the low byte is mirrored, with the flip captured before reading the parts.
  const x = spriteMirrored ? (base & ~BYTE_MASK) | ((SCENE_MIRROR_X - base) & BYTE_MASK) : base;
  for (let part = SPRITE_PARTS - 1; part >= 0; part--) {
    let offset = tableAt(t.spriteParts, part * 2);
    if (mirrored(wram)) offset = ((offset ^ BYTE_MASK) + 1) & WORD_MASK;
    setCutsceneSprite(wram, part, offset + x, tableAt(t.spriteParts, part * 2 + 1), spriteMirrored);
  }
  setCutsceneSpritesLarge(wram);
}

// The cutscene sprite buffer into the OAM.
export function sendCutsceneSprites(video, wram) {
  sendFrontendSprites(video, wram);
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
function setCutscenePortraitSprite(wram, position) {
  setFrontendSpriteWord(wram, 'entries', PORTRAIT_ENTRY, position);
  setFrontendSpriteWord(wram, 'entries', PORTRAIT_ENTRY + OAM_NAME_BYTE, PORTRAIT_TILE);
}

export function drawCutscenePortrait(wram, offset) {
  // Three times the offset (the shift's carry included), in 1/256.
  const triple = ((offset << 1) & WORD_MASK) + offset + ((offset >>> (WORD_BITS - 1)) & 1);
  setCutscenePortraitSprite(wram, (PORTRAIT_POSITION - swap(triple & WORD_MASK)) & WORD_MASK);
}
