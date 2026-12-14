// The scene screen on the SNES picture: the video reset of the scene start (81:EB97),
// the packed pictures of the scene command lists (81:EC2F) and the composed scene tiles
// of the room load (81:9AE6).
import { sendFrontendSprites } from './sprite-buffer.mjs';
import { frontendSprites, SPRITE_HIDDEN_TOP } from '../state/sprites.mjs';
import { frameControlState } from '../state/frame-control.mjs';
import { SCENE_LAYER_HIGH } from '../data/wram.mjs';
import { WRAM_BASE } from '../constants/memory-map.mjs';
import { BYTE_MASK, WORD_BITS } from '../constants/bits.mjs';
import { unpackStream } from '../system/unpack.mjs';
import { videoOf } from '../video/picture-video.mjs';
import { CGRAM_COLOURS, PLANE_PAIR_BYTES, VMAINC_INCREMENT_AFTER_HIGH } from '../constants/ppu.mjs';

// The scene start fills CGRAM from colour 16 on (wrapping) with the clear colour;
// 81:EE4E is the zero byte that clears VRAM.
const FIRST_CLEARED_COLOUR = 0x10,
  VRAM_ZERO_BYTE = 0x81ee4e;
// The room's composed tiles go to VRAM from word address 1000: a 4-bit character is
// 16 words (Book I PDF 197, A-2; layout figure on PDF 207, A-12), two plane pairs,
// each row the low and the high byte of a VRAM word.
const SCENE_TILES_VRAM = 0x1000,
  PLANE_BYTES = 8,
  PLANE_PAIRS = 2,
  EMPTY_TILE = new Array(PLANE_PAIRS * PLANE_BYTES).fill(0);

// Hide the existing sprites and clear their size bits (81:EDB6). Their top line
// encodes as F0 in the OAM buffer. Picture and attribute fields are untouched.
export function hideSceneSprites(wram) {
  const list = frontendSprites(wram);
  list.x.fill(BYTE_MASK);
  list.y.fill(SPRITE_HIDDEN_TOP);
  list.large.fill(0);
}
// Default registers, empty VRAM, the (hidden) scene sprites in the OAM and the colours
// from 16 on in the clear colour, read after the OAM copy.
export function resetSceneVideo(video, wram) {
  video.resetRegisters();
  video.clearVram(VRAM_ZERO_BYTE);
  sendFrontendSprites(video, wram);
  video.setColours(
    FIRST_CLEARED_COLOUR,
    ...Array(CGRAM_COLOURS).fill(frameControlState(wram).clearColour),
  );
}

export function prepareSceneVideo(video, wram) {
  hideSceneSprites(wram);
  resetSceneVideo(video, wram);
  frameControlState(wram).clearColour = 0;
}

// A single register write of a scene list (a PPU register's low address byte and its
// value), in bank 80 (the data bank of 81:ECB7) as a byte at the original's site.
const REGISTER_BANK = 0x800000,
  REGISTER_SITE = 0x81ecc7;
export function setSceneRegister(port, register, value) {
  port.write(REGISTER_BANK | register, value, 1, REGISTER_SITE);
}
// Read the packed picture arguments in list order. The high scene layer aliases
// the unpack workspace and supplies the transfer only after unpacking finishes.
export function showPackedScenePicture(mem, video, command) {
  const { address, sourceOffset, bankWord, bytes } = command;
  unpackStream(mem, ((bankWord & BYTE_MASK) << WORD_BITS) | sourceOffset, SCENE_LAYER_HIGH);
  videoOf(video).transfer(0, { to: 'vram', address, bytes, source: WRAM_BASE + SCENE_LAYER_HIGH }, [
    'increment',
    'mode',
    'target',
    'address',
    'bytes',
    'source',
    'bank',
    'start',
  ]);
}

// The scene tile upload starts at the first scene tile, word by word.
export function startSceneTiles(video) {
  video.setVramIncrement(VMAINC_INCREMENT_AFTER_HIGH, 2);
  video.setVramAddress(SCENE_TILES_VRAM);
}
// An unused stack entry sends a tile of zeros.
export function sendEmptySceneTile(video) {
  video.writeVramWords(EMPTY_TILE);
}
// The next composed tile of the scene tile cache (its 32 bytes plane by plane).
export function sendSceneTile(video, cache) {
  for (let pair = 0; pair < PLANE_PAIRS; pair++)
    for (let row = 0; row < PLANE_BYTES; row++) {
      const at = pair * PLANE_PAIR_BYTES + row;
      video.writeVramBytes(cache.readComposed(at, 1), cache.readComposed(at + PLANE_BYTES, 1));
    }
}
