// Scene palette reset and its shared presentation state.
import { paletteState, PALETTE_CAPACITY } from '../state/palettes.mjs';
import { setUpPaletteChannel } from './game-screen-video.mjs';
import { WORD_MASK } from '../constants/bits.mjs';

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
