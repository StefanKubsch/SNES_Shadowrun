import { paletteCycle, paletteCycleRecord } from '../content/scenes.mjs';
// Scene palette reset and its shared presentation state.
import { paletteState, PALETTE_CAPACITY } from '../platform/palette-state.mjs';
import { setUpPaletteChannel } from './game-screen-video.mjs';
import { NIBBLE_BITS, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';

// The scene palette slots free, the palette channel set up, the palette request and
// both palette cycles reset (81:8CB9 with 81:8000); without video see
// setUpPaletteChannel.
export function resetScenePalettes(wram, video = null) {
  const state = paletteState(wram);
  state.sceneCount = 0;
  for (let n = PALETTE_CAPACITY.scene - 1; n >= 0; n--) state.writeSceneSlot(n * 2, WORD_MASK);
  setUpPaletteChannel(wram, video);
  state.sceneUpload = 0;
  state.requestPointer = 0;
  state.cycleCount = 0;
  for (let n = PALETTE_CAPACITY.cycles - 1; n >= 0; n--) {
    const cycle = state.cycle(n);
    cycle.step = 0;
    cycle.progress = 0;
    cycle.index = 0;
  }
}

const CYCLE_SLOTS_END = 2;

// Look palette up in the palette cycles (81:801A): a hit fills the next of the two
// cycle slots for scene palette slot.
function addPaletteCycle(mem, wram, palette, slot) {
  const state = paletteState(wram);
  const record = paletteCycleRecord(mem, palette);
  if (record === undefined) return;
  state.cycleRecord = record;
  const end = state.cycleCount;
  if (end === CYCLE_SLOTS_END) return;
  const target = state.cycle(end),
    cycle = paletteCycle(mem, record);
  target.direction = ((slot << NIBBLE_BITS) | cycle.direction) & WORD_MASK;
  target.bytes = cycle.bytes;
  target.step = cycle.step;
  target.count = cycle.count;
  target.table = cycle.colours;
  state.cycleCount = end + 1;
}
// The scene palette slot of palette (81:8CE0); a palette seen first gets the next slot
// and is looked up in the palette cycles.
export function scenePaletteSlot(mem, wram, palette) {
  const state = paletteState(wram),
    offset = (palette << 1) & WORD_MASK,
    slot = state.readSceneSlot(offset);
  if (!(slot & WORD_SIGN)) return slot;
  const count = (state.sceneCount + 1) & WORD_MASK;
  state.writeSceneSlot(offset, count);
  state.sceneCount = count;
  const index = ((palette << 1) & WORD_MASK) >>> 1;
  state.writeSceneList((count << 1) & WORD_MASK, index);
  addPaletteCycle(mem, wram, index, count);
  return state.sceneCount;
}
