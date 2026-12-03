import { workspaceWord, workspaceByte } from './workspace-words.mjs';
// Matrix scene lifecycle, scrolling and frame callback state.
// Byte-only decker/results and the extra-node word retain their original widths.
import * as W from '../data/wram.mjs';
import { FRONTEND_SPRITE_SOURCE, matrixWorkWord } from './objects.mjs';
import { BYTE_MASK, BYTE_BITS, LONG_MASK } from '../constants/bits.mjs';
export const MATRIX_SCENE = Object.freeze({
  jackOutButton: W.PAD_X,
  spriteSource: FRONTEND_SPRITE_SOURCE,
});
const WORDS = {
    animation: W.MATRIX_ANIMATION,
    animationClock: W.MATRIX_ANIMATION_CLOCK,
    animationSpeed: W.MATRIX_ANIMATION_SPEED,
    animationStep: W.MATRIX_ANIMATION_STEP,
    cpuBits: W.MATRIX_CPU_BITS,
    dataBits: W.MATRIX_DATA_BITS,
    deathCounter: W.MATRIX_DEATH_COUNTER,
    dmaEnd: W.MATRIX_DMA_END,
    dmaRecords: W.MATRIX_DMA_RECORDS,
    downloadBits: W.MATRIX_DOWNLOAD_BITS,
    extraNodes: W.MATRIX_EXTRA_NODES,
    farScrollX: W.MATRIX_FAR_SCROLL_X,
    farScrollY: W.MATRIX_FAR_SCROLL_Y,
    health: W.MATRIX_HEALTH,
    map: W.MATRIX_MAP,
    mapEdit: W.MATRIX_MAP_EDIT,
    memory: W.MATRIX_MEMORY,
    memoryLimit: W.MATRIX_MEMORY_LIMIT,
    memoryShown: W.MATRIX_MEMORY_SHOWN,
    personaX: W.MATRIX_PERSONA_X,
    personaY: W.MATRIX_PERSONA_Y,
    scrollX: W.MATRIX_SCROLL_X,
    scrollY: W.MATRIX_SCROLL_Y,
    speedX: W.MATRIX_SPEED_X,
    speedY: W.MATRIX_SPEED_Y,
    state: W.MATRIX_STATE,
    stateClock: W.MATRIX_STATE_CLOCK,
    stateFrames: W.MATRIX_STATE_FRAMES,
    padHeld: W.PAD_HELD,
    padPressed: W.PAD_PRESSED,
    randomState: W.RANDOM_STATE,
  },
  BYTES = {
    deckerHealth: W.DECKER_HEALTH,
    deckerMemory: W.DECKER_MEMORY,
    deckerDataBits: W.DECKER_DATA_BITS,
    deckerDownloadBits: W.DECKER_DOWNLOAD_BITS,
    system: W.MATRIX_SYSTEM,
    messages: W.MATRIX_MESSAGES,
    healthByte: W.MATRIX_HEALTH,
    dataBitsByte: W.MATRIX_DATA_BITS,
    downloadBitsByte: W.MATRIX_DOWNLOAD_BITS,
  };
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
        Object.entries(MATRIX_WORDS).map(([n, name]) => [n, matrixWorkWord(mem.wram, name)]),
      ),
      ...Object.fromEntries(
        Object.entries(BYTES).map(([n, at]) => [n, workspaceByte(mem.wram, at)]),
      ),
    },
  );
  states.set(mem, state);
  return state;
}
