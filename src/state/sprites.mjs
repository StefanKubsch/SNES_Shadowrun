// The sprite lists of the game (phase 5, docs/READABLE-GAME.md), in neutral terms: the
// 128 sprites the object pass enters each frame (src/game/sprite-list.mjs and
// object-sprites.mjs), in drawing order, and the front end's list, which the title,
// start menu, intro, cutscenes, Matrix and scene start build. The SNES form (the OAM buffer 7E:3D08-3F27, its byte
// boundary and the transfer to the picture) is built from it by the platform layer
// (src/platform/sprite-buffer.mjs).
//
// Per sprite: the screen column x (0-511; from 256 on the sprite enters from the left
// edge), the top line y (0-255), the picture (character 0-511 over both character
// tables), palette (0-7), priority (0-3), the horizontal and vertical flips and the
// large size (0 or 1 each).
export const SPRITE_COUNT = 128;
// A top line below every picture line: the sprite is not drawn.
export const SPRITE_HIDDEN_TOP = 0xf1;

const newSpriteList = () => ({
  x: new Uint16Array(SPRITE_COUNT),
  y: new Uint8Array(SPRITE_COUNT),
  picture: new Uint16Array(SPRITE_COUNT),
  palette: new Uint8Array(SPRITE_COUNT),
  priority: new Uint8Array(SPRITE_COUNT),
  hFlip: new Uint8Array(SPRITE_COUNT),
  vFlip: new Uint8Array(SPRITE_COUNT),
  large: new Uint8Array(SPRITE_COUNT),
});

const lists = new WeakMap();
// The sprite list of the store. A new list is filled once by fill: the platform layer
// imports the store's old buffer bytes when it detaches the list (the live game does
// that at construction).
export function detachSprites(wram, fill = null) {
  let list = lists.get(wram);
  if (!list) {
    list = newSpriteList();
    lists.set(wram, list);
    fill?.(list, wram);
  }
  return list;
}
export const spriteTable = (wram) => detachSprites(wram);

// The front end's sprite list of the store; it starts empty.
const frontendLists = new WeakMap();
export function frontendSprites(wram) {
  let list = frontendLists.get(wram);
  if (!list) {
    list = newSpriteList();
    frontendLists.set(wram, list);
  }
  return list;
}
