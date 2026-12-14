import { matrixPresentationState } from './matrix-presentation.mjs';
// Matrix frame presentation, including blink cadence and the late cursor read.
import { tableAt } from '../content/table-value.mjs';
import { entryOf } from '../matrix/matrix-tables.mjs';
import { matrixSceneState } from '../state/matrix-scene.mjs';
import { sendLayerCopies } from './matrix-transfers.mjs';
import {
  clearMatrixTextRow,
  scrollMatrixLayers,
  sendMatrixSprites,
  setMatrixBlinkColour,
  setMatrixWindowScroll,
  setMatrixTextTile,
  showMatrixTextColours,
} from './matrix-video.mjs';

// NMI: the text half green in palette 0 and full green in palette 1 on a black backdrop;
// the blink colours (m.tables.blinkColours) go to text palettes 2 and 3 every 16 and 8
// frames; the text row that scrolls in next is cleared (src/platform/matrix-video.mjs); the text cursor is tile 02
// with palette 3 and priority.
const GREEN_HALF = 0x01e0,
  GREEN_FULL = 0x03e0,
  BLINK_INDEX_MASK = 3,
  BLINK_A_FRAMES_MASK = 15,
  BLINK_B_FRAMES_MASK = 7,
  BLINK_A_PALETTE = 2,
  BLINK_B_PALETTE = 3,
  CURSOR_TILE = 0x2c02;

export function presentMatrixFrame(m) {
  const state = matrixSceneState(m.mem),
    presentation = matrixPresentationState(m.wram),
    { mem, wram, video } = m;
  sendMatrixSprites(video, wram);
  state.farScrollX = state.scrollX >>> 1;
  state.farScrollY = state.scrollY >>> 1;
  showMatrixTextColours(video, GREEN_HALF, GREEN_FULL);
  const textScroll = state.textScroll;
  setMatrixWindowScroll(mem, textScroll);
  scrollMatrixLayers(
    video,
    textScroll,
    state.scrollX,
    state.scrollY,
    state.farScrollX,
    state.farScrollY,
  );
  const frame = state.randomState;
  for (const [mask, cycle, palette] of [
    [BLINK_A_FRAMES_MASK, 'colourCycleA', BLINK_A_PALETTE],
    [BLINK_B_FRAMES_MASK, 'colourCycleB', BLINK_B_PALETTE],
  ]) {
    if (frame & mask) continue;
    const step = presentation[cycle];
    setMatrixBlinkColour(video, palette, tableAt(m.tables.blinkColours, entryOf(step)));
    presentation[cycle] = (step + 2) & BLINK_INDEX_MASK;
  }
  clearMatrixTextRow(video, textScroll);
  setMatrixTextTile(video, presentation.textCursorShown, 0);
  sendLayerCopies(wram, video);
  const cursor = state.textCursor;
  presentation.textCursorShown = cursor;
  setMatrixTextTile(video, cursor, CURSOR_TILE);
}
