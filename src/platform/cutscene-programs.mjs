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
import { clearCutsceneText, sendCutsceneText, setCutsceneFarLine } from './cutscene-layers.mjs';
import { cutsceneState } from '../state/cutscene.mjs';
import { LAYER_BG1, LAYER_BG2, LAYER_BG3, LAYER_OBJ } from '../constants/ppu.mjs';
import {
  BYTE_BITS,
  BYTE_MASK,
  BYTE_SIGN,
  NIBBLE_BITS,
  WORD_MASK,
  WORD_SIGN,
} from '../constants/bits.mjs';

const LAYER_CHANNEL = 5,
  SCROLL_CHANNEL = 6,
  WINDOW_CHANNEL = 7,
  LAYER_ENTRY_BYTES = 2,
  SCROLL_ENTRY_BYTES = 3,
  SCENE_LAYERS = LAYER_BG1 | LAYER_BG2 | LAYER_OBJ,
  TOP_LINES = 0x4c,
  LINE_ENTRIES = 64,
  layerEntry = (layers, lines) => (layers << BYTE_BITS) | lines;
const POSITION_SCROLL_SHIFT = 7,
  SCROLL_MIRROR = 0x1ff,
  HEAD_SCROLL_Y = 8,
  HEAD_LINES_OFFSET = 6,
  LINE_SCROLL_ENTRIES = 45,
  PITCH_STEP_BIAS = 0x3f00,
  PITCH_FAR_LINE = 0x50,
  PITCH_TOP_LINES = 0x67,
  PITCH_LINES = 0x3c,
  CREDITS_TEXT_LINES = 0x28,
  CREDITS_SCROLL_ENTRIES = 3;

const LINE_MASK = LINE_ENTRIES - 1,
  LINE_HALF = LINE_ENTRIES / 2,
  TINT_SECOND_LINE = 0x23;

// Fill the layer program (the scene layers on every line, no text) and point channel 5
// at it.
export function resetCutsceneTextLayer(mem, video) {
  clearCutsceneText(mem);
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

// A line of the credits fade: the text layer shown or hidden on the line for the count
// in the low six bits, counted from the middle outwards.
function tint(mem, count, shown) {
  const flipped = (count ^ LINE_MASK) & WORD_MASK,
    carry = flipped >= LINE_HALF ? 1 : 0;
  setTextLine(mem, ((flipped << 1) | carry) & LINE_MASK, shown);
}
// Reveal the credits during the first 64 frames and hide them during the last 64.
export function showCreditsLayerFade(mem, counter, pageFrames) {
  const fadeInEnd = pageFrames - LINE_ENTRIES;
  if (counter >= fadeInEnd) {
    const count = counter - fadeInEnd;
    tint(mem, count, true);
    if (((count + TINT_SECOND_LINE) & WORD_MASK) >= LINE_ENTRIES)
      tint(mem, (count + TINT_SECOND_LINE) & WORD_MASK, true);
    return;
  }
  if (counter >= LINE_ENTRIES) return;
  tint(mem, counter, false);
  if (((counter + TINT_SECOND_LINE) & WORD_MASK) >= LINE_ENTRIES)
    tint(mem, (counter + TINT_SECOND_LINE) & WORD_MASK, false);
}

// Point channel 6 at the far layer scroll program.
function pointFarScrollProgram(video) {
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
function endFarScrollProgram(mem, entry) {
  cutsceneBuffer(mem, 'lineScroll').setByte(entry * SCROLL_ENTRY_BYTES, 0);
}
// Run the far layer scroll program with the window, and the layer program if asked.
function runFarScrollProgram(video, withLayers) {
  video.transfer(SCROLL_CHANNEL, { to: 'bg2Scroll', source: cutsceneBufferAddress('lineScroll') }, [
    'mode',
    'target',
    'bank',
  ]);
  video.enableHdma(
    (1 << SCROLL_CHANNEL) | (1 << WINDOW_CHANNEL) | (withLayers ? 1 << LAYER_CHANNEL : 0),
  );
}
const swap = (word) => ((word << BYTE_BITS) | (word >>> BYTE_BITS)) & WORD_MASK;

function firstScroll(position, mirrored) {
  const column = position >>> POSITION_SCROLL_SHIFT;
  return ((column ^ (mirrored ? SCROLL_MIRROR : 0)) & BYTE_MASK) << BYTE_BITS;
}

function scrollStep(position, bias, mirrored) {
  const step = ((position + bias) & WORD_MASK) >>> NIBBLE_BITS;
  return mirrored ? -step & WORD_MASK : step;
}

// Read the live speed after the transfer source is set, then publish the first entry.
function scrollHead(m) {
  const state = cutsceneState(m.wram),
    { mem, video } = m,
    speed = state.speed;
  setCutsceneFarLine(video, (HEAD_SCROLL_Y - speed) & BYTE_MASK);
  let lines = (speed - HEAD_LINES_OFFSET) & BYTE_MASK;
  if (lines === 0 || lines & BYTE_SIGN) lines = 1;
  setFarScrollEntry(mem, 0, lines, 0);
}

export function showCutscenePitchScroll(mem, wram, video) {
  const state = cutsceneState(wram),
    position = state.position,
    mirrored = (state.scene & WORD_SIGN) !== 0,
    step = scrollStep(position, PITCH_STEP_BIAS, mirrored);
  let scroll = firstScroll(position, mirrored);
  pointFarScrollProgram(video);
  setCutsceneFarLine(video, PITCH_FAR_LINE);
  setFarScrollEntry(mem, 0, PITCH_TOP_LINES, scroll >>> BYTE_BITS);
  for (let entry = 1; entry <= PITCH_LINES; entry++) {
    scroll = (scroll + step) & WORD_MASK;
    setFarScrollEntry(mem, entry, 1, swap(scroll));
  }
  // The original leaves the entry immediately behind the last line untouched.
  endFarScrollProgram(mem, PITCH_LINES + 2);
  runFarScrollProgram(video, false);
}

export function showCutsceneLineScroll(m) {
  const { mem, wram, video } = m,
    state = cutsceneState(wram),
    position = state.position,
    mirrored = (state.scene & WORD_SIGN) !== 0,
    step = scrollStep(position, 0, mirrored);
  let scroll = firstScroll(position, mirrored);
  pointFarScrollProgram(video);
  scrollHead(m);
  endFarScrollProgram(mem, LINE_SCROLL_ENTRIES + 1);
  for (let entry = LINE_SCROLL_ENTRIES; entry !== 0; entry--) {
    setFarScrollEntry(mem, entry, 1, swap(scroll));
    scroll = (scroll + step) & WORD_MASK;
  }
  runFarScrollProgram(video, false);
}

export function showCutsceneCreditsScroll(m) {
  const state = cutsceneState(m.wram),
    { mem, video } = m;
  sendCutsceneText(video);
  const scroll = (state.position >>> POSITION_SCROLL_SHIFT) ^ SCROLL_MIRROR;
  pointFarScrollProgram(video);
  scrollHead(m);
  setFarScrollEntry(mem, 1, CREDITS_TEXT_LINES, (scroll << 1) & WORD_MASK);
  setFarScrollEntry(mem, 2, 1, scroll);
  endFarScrollProgram(mem, CREDITS_SCROLL_ENTRIES);
  runFarScrollProgram(video, true);
}

// Stop every display program.
export function stopCutscenePrograms(video) {
  video.enableHdma(0);
}
