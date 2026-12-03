import { matrixState } from './matrix.mjs';
import { frontendState } from './frontend.mjs';
import { ownedField, ownedByte, joinedWord } from './named-fields.mjs';
import { workspaceWord } from './workspace-words.mjs';
// Matrix scene lifecycle, scrolling and frame callback state.
// Byte-only decker/results and the extra-node word retain their original widths.
import * as W from '../data/wram.mjs';
import { FRONTEND_SPRITE_SOURCE, matrixWorkWord } from './objects.mjs';
import { matrixObjectListWord } from './matrix-world.mjs';
import { BYTE_MASK, BYTE_BITS, LONG_MASK } from '../constants/bits.mjs';
export const MATRIX_SCENE = Object.freeze({
  jackOutButton: W.PAD_X,
  spriteSource: FRONTEND_SPRITE_SOURCE,
});
const WORDS = {},
  // Low bytes of Matrix owner words.
  LOW_BYTES = { healthByte: 'health', dataBitsByte: 'dataBits', downloadBitsByte: 'downloadBits' };
const MATRIX_WORDS = {
  colourCycleA: 'colourCycleA',
  colourCycleB: 'colourCycleB',
  direction: 'directions',
  objectType: 'objectKinds',
  textColumns: 'textColumns',
  textCursor: 'textCursor',
  textCursorShown: 'textCursorShown',
  textLines: 'textLines',
  textScroll: 'textScroll',
};
// Owner fields of WORDS by name: [owner, field, index].
const OWNED_WORDS = {
  animation: [matrixState, 'animation'],
  animationClock: [matrixState, 'animationClock'],
  animationSpeed: [matrixState, 'animationSpeed'],
  animationStep: [matrixState, 'animationStep'],
  cpuBits: [matrixState, 'cpuBits'],
  dataBits: [matrixState, 'dataBits'],
  deathCounter: [matrixState, 'deathCounter'],
  dmaEnd: [matrixState, 'dmaEnd'],
  dmaRecords: [matrixState, 'dmaRecords'],
  downloadBits: [matrixState, 'downloadBits'],
  farScrollX: [matrixState, 'farScrollX'],
  farScrollY: [matrixState, 'farScrollY'],
  health: [matrixState, 'health'],
  map: [matrixState, 'mapOffset'],
  mapEdit: [matrixState, 'mapEdit'],
  memory: [matrixState, 'memory'],
  memoryLimit: [matrixState, 'memoryLimit'],
  memoryShown: [matrixState, 'memoryShown'],
  personaY: [matrixState, 'personaY'],
  scrollX: [matrixState, 'scrollX'],
  scrollY: [matrixState, 'scrollY'],
  speedY: [matrixState, 'speedYHead'],
  state: [matrixState, 'state'],
  stateClock: [matrixState, 'clock'],
  stateFrames: [matrixState, 'frames'],
  padHeld: [frontendState, 'padHeld'],
  padPressed: [frontendState, 'padPressed'],
  randomState: [frontendState, 'randomState'],
};
// Owner fields of BYTES by name: [owner, field, index].
const OWNED_BYTES = {
  deckerHealth: [matrixState, 'deckerHealth'],
  deckerMemory: [matrixState, 'deckerMemory'],
  deckerDataBits: [matrixState, 'deckerData'],
  deckerDownloadBits: [matrixState, 'deckerDownloads'],
  system: [matrixState, 'system'],
  messages: [matrixState, 'messages'],
};
const states = new WeakMap();
export function matrixSceneState(mem) {
  let state = states.get(mem);
  if (state) return state;
  state = Object.defineProperties(
    {
      writeCountText(offset, value) {
        const at = W.MATRIX_IC_TEXT_BUFFER + offset;
        mem.write8(at & LONG_MASK, value & BYTE_MASK);
        mem.write8((at + 1) & LONG_MASK, (value >>> BYTE_BITS) & BYTE_MASK);
      },
    },
    {
      ...Object.fromEntries(
        Object.entries(WORDS).map(([n, at]) => [n, workspaceWord(mem.wram, at)]),
      ),
      ...Object.fromEntries(
        Object.entries(OWNED_WORDS).map(([name, [owner, field, index = 0]]) => [
          name,
          ownedField(mem.wram, owner, field, index),
        ]),
      ),
      // The extra nodes byte and the system byte after it, read as one word.
      extraNodes: joinedWord(
        ownedField(mem.wram, matrixState, 'extraNodes'),
        ownedField(mem.wram, matrixState, 'system'),
      ),
      // The persona's x and x speed: the first words of the Matrix object lists.
      personaX: matrixObjectListWord(mem.wram, 'x', 0),
      speedX: matrixObjectListWord(mem.wram, 'speedX', 0),
      ...Object.fromEntries(
        Object.entries(MATRIX_WORDS).map(([n, name]) => [n, matrixWorkWord(mem.wram, name)]),
      ),
      ...Object.fromEntries(
        Object.entries(LOW_BYTES).map(([n, name]) => [
          n,
          ownedByte(mem.wram, matrixState, name, 0, 0),
        ]),
      ),
      ...Object.fromEntries(
        Object.entries(OWNED_BYTES).map(([name, [owner, field, index = 0]]) => [
          name,
          ownedField(mem.wram, owner, field, index),
        ]),
      ),
    },
  );
  states.set(mem, state);
  return state;
}
