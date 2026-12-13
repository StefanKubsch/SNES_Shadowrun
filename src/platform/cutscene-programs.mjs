// The cutscenes' per-line display programs on the SNES picture (presentation layer,
// docs/READABLE-GAME.md, phase 5 screen-setups).
//
// An H-DMA table (Book I, book1_text.pdf PDF 87, 2-17-4; the line count byte 43xA,
// PDF 152) holds entries of a line count (bits 0-6) and the register value for those
// lines; a count of 0 ends it. Two programs run from tables in bank 7E:
// - the layer program on channel 5 sets the main screen layers (TM; PDF 128, 2-27-14),
//   two bytes an entry: the near and far layers and the sprites for the top 76 lines,
//   then 64 single lines that may add the text layer (the credits fade);
// - the far layer scroll program on channel 6 sets BG2HOFS (written twice, low byte
//   first; PDF 120, 2-27-6) from the picture map buffer, three bytes an entry.
// Channel 7 runs the window edges (src/platform/scene-window.mjs).
import { cutsceneBuffer, cutsceneBufferAddress } from './cutscene-buffers.mjs';
import { LAYER_BG1, LAYER_BG2, LAYER_BG3, LAYER_OBJ } from '../constants/ppu.mjs';
import { BYTE_BITS } from '../constants/bits.mjs';

const LAYER_CHANNEL = 5,
  SCROLL_CHANNEL = 6,
  WINDOW_CHANNEL = 7,
  LAYER_ENTRY_BYTES = 2,
  SCROLL_ENTRY_BYTES = 3,
  SCENE_LAYERS = LAYER_BG1 | LAYER_BG2 | LAYER_OBJ,
  TOP_LINES = 0x4c,
  LINE_ENTRIES = 64,
  layerEntry = (layers, lines) => (layers << BYTE_BITS) | lines;

/** Single lines of the layer program, 0 to 63. */
export const LAYER_PROGRAM_LINES = LINE_ENTRIES;

// Fill the layer program (the scene layers on every line, no text) and point channel 5
// at it.
export function startLayerProgram(mem, video) {
  const table = cutsceneBuffer(mem, 'layerTable');
  table.setWord(0, layerEntry(SCENE_LAYERS, TOP_LINES));
  table.setWord((LINE_ENTRIES + 1) * LAYER_ENTRY_BYTES, 0);
  for (let line = LINE_ENTRIES - 1; line >= 0; line--) setTextLine(mem, line, false);
  video.transfer(LAYER_CHANNEL, { to: 'mainLayers', source: cutsceneBufferAddress('layerTable') }, [
    'source',
    'mode',
    'target',
    'bank',
  ]);
}
// Show or hide the text layer on a single line (0 to 63) of the layer program.
export function setTextLine(mem, line, shown) {
  cutsceneBuffer(mem, 'layerTable').setWord(
    (1 + line) * LAYER_ENTRY_BYTES,
    layerEntry(shown ? SCENE_LAYERS | LAYER_BG3 : SCENE_LAYERS, 1),
  );
}

// Point channel 6 at the far layer scroll program.
export function pointFarScrollProgram(video) {
  video.transfer(SCROLL_CHANNEL, { source: cutsceneBufferAddress('lineScroll') }, ['source']);
}
// An entry of the far layer scroll program: lines with the BG2HOFS value.
export function setFarScrollEntry(mem, entry, lines, value) {
  const table = cutsceneBuffer(mem, 'lineScroll'),
    at = entry * SCROLL_ENTRY_BYTES;
  table.setByte(at, lines);
  table.setWord(at + 1, value);
}
// The end mark of the far layer scroll program at an entry.
export function endFarScrollProgram(mem, entry) {
  cutsceneBuffer(mem, 'lineScroll').setByte(entry * SCROLL_ENTRY_BYTES, 0);
}
// Run the far layer scroll program with the window, and the layer program if asked.
export function runFarScrollProgram(video, withLayers) {
  video.transfer(SCROLL_CHANNEL, { to: 'bg2Scroll', source: cutsceneBufferAddress('lineScroll') }, [
    'mode',
    'target',
    'bank',
  ]);
  video.enableHdma(
    (1 << SCROLL_CHANNEL) | (1 << WINDOW_CHANNEL) | (withLayers ? 1 << LAYER_CHANNEL : 0),
  );
}
// Stop every display program.
export function stopCutscenePrograms(video) {
  video.enableHdma(0);
}
