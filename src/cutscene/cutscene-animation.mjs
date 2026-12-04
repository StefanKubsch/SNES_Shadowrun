// Cutscene sound, scroll, portrait, sprite and credits animations.
import { taskStop } from '../system/task-stop.mjs';
import { decodeOnce, tableEntries } from '../data/named-tables.mjs';
import {
  cutsceneBuffer,
  cutsceneBufferAddress,
  cutsceneState,
  CUTSCENE_RESOURCES,
} from '../state/cutscene.mjs';
import {
  BG_2,
  LAYER_BG1,
  LAYER_BG2,
  LAYER_BG3,
  LAYER_OBJ,
  OAM_HIGH_ALL_LARGE,
  OAM_NAME_BYTE,
  TILE_H_FLIP,
  TILE_PRIORITY,
} from '../constants/ppu.mjs';
import {
  APU_COMMAND_SOUND_VOICES,
  APU_COMMAND_SOUND_VOLUME,
  APU_COMMAND_VOICE_PITCH,
} from '../constants/sound-commands.mjs';
import {
  BYTE_BITS,
  BYTE_MASK,
  NIBBLE_BITS,
  NIBBLE_MASK,
  WORD_BITS,
  WORD_MASK,
  WORD_SIGN,
} from '../constants/bits.mjs';

const ANIMATION_BANK = 0x810000;
// Scene buffers (cutsceneBuffer in state/cutscene.mjs): the picture map (also the
// H-DMA table of channel 6 that scrolls BG2 per line, three bytes an entry), the 32 by
// 32 text map after it, the credits text and its character map, and the TM H-DMA table
// of 81:D37D (main layers for 76 lines, then 64 single lines, two bytes an entry).
export const MAP_BYTES = CUTSCENE_RESOURCES.mapBytes,
  CREDITS_BUFFER = CUTSCENE_RESOURCES.creditsOffset,
  CHARACTER_MAP = CUTSCENE_RESOURCES.characterMapOffset,
  SCENE_LAYERS = LAYER_BG1 | LAYER_BG2 | LAYER_OBJ;
const TM_LINES_OFFSET = 2,
  HDMA_ENTRY_BYTES = 3,
  TM_TOP_LINES = 0x4c,
  TM_LINE_PAIRS_LAST = 0x7e,
  TM_LINES = 0x40,
  TM_LINE_MASK = TM_LINES - 1,
  TM_LINE_HALF = 0x20,
  TM_LINE = (SCENE_LAYERS << BYTE_BITS) | 1,
  TM_LINE_WITH_BG3 = ((SCENE_LAYERS | LAYER_BG3) << BYTE_BITS) | 1;
// The BG2 position is the scroll times 128; a mirrored scene scrolls the other way.
const POSITION_SCROLL_SHIFT = 7,
  SCROLL_MIRROR = 0x1ff;
// H-DMA of BG2HOFS (written twice per line) from bank 7E on channel 6, with 7 or 5 and 7.
// H-DMA channel 5 sets the main layers per line, channel 6 the BG2 line scroll.
const TM_CHANNEL = 5,
  SCROLL_CHANNEL = 6;
const HDMA_CHANNELS_6_7 = 0xc0,
  HDMA_CHANNELS_5_7 = 0xe0;
// Line scroll: an 8.8 scroll and its step per line (the position, plus 3F00 for the
// pitch scene, divided by 16). The line scroll scene fills 45 entries; the scenes
// start with BG2 scrolled up by 8 - speed for speed - 6 lines (at least 1).
const LINE_STEP_BIAS = 0x3f00,
  HEAD_SCROLL_Y = 8,
  HEAD_LINES_OFFSET = 6,
  LINE_SCROLL_LAST_ENTRY = 0x87;
// Engine scene 81:CFCC: on frames with the low three counter bits clear, sound 0D on
// voices 0 and 1, both volume nibbles from bits 6-9 of the speed; the sprites shake
// by 8 displacement steps (mask 3).
const ENGINE_SOUND_FRAMES_MASK = 7,
  ENGINE_VOICES = 3,
  SPEED_VOLUME_BITS = 0x3c0,
  ENGINE_SOUND = 13,
  ENGINE_STEP_SHIFT = 11,
  ENGINE_STEPS_MASK = 7,
  ENGINE_DISPLACEMENT_MASK = 3;
// Pitch scene 81:D02A: sound 27 on voice 0 with volume nibbles 4 and 4, then the pitch
// 264 + 16 per displacement step (16 steps, mask 7); BG2 scrolled to 50, a first
// H-DMA entry of 67 lines, then 60 single lines.
const PITCH_VOICES = 1,
  PITCH_SOUND = 0x4427,
  PITCH_BASE = 0x264,
  PITCH_STEPS_MASK = 15,
  PITCH_DISPLACEMENT_MASK = 7,
  PITCH_BG2_SCROLL_Y = 0x50,
  PITCH_TOP_LINES = 0x67,
  PITCH_LINES = 0x3c;
// Portrait 81:D11A: a sprite (OAM entry 7, character 08, priority 3) at Y 8A, X AF
// minus 3/256 of the argument; for 128 frames it takes SCENE_ARGUMENT, then
// SCENE_ARGUMENT_MOVED.
const PORTRAIT_STEPS = 0x80,
  PORTRAIT_POSITION = 0x8aaf,
  PORTRAIT_ENTRY = 0x1c,
  PORTRAIT_TILE = 0x3008;
// Credits 81:D1F0: the text map goes to VRAM 0800 by DMA; a page stays 500 frames;
// its lines (32 columns, characters from 20 through 7E:56A8) are centred around
// map offset 380, two map rows (80 bytes) apart. During the first 64 frames
// (counter from 1F4 down to 1B4) and the last 64 the TM lines add BG3, the second
// line 23 behind; the BG2 line scroll has a 40-line entry.
const TEXT_MAP_VRAM = 0x800,
  CREDITS_PAGE_FRAMES = 0x1f4,
  CREDITS_FADE_IN_END = 0x1b4,
  CREDITS_CENTRE = 0x380,
  CREDITS_TEXT_LINES = 0x28,
  TINT_SECOND_LINE = 0x23,
  TEXT_COLUMNS = 0x20,
  FIRST_CHARACTER = 0x20,
  WORD_OFFSET_MASK = 0xfe,
  TEXT_LINE_BYTES = 0x80,
  MAP_ROW_MASK = 0xffc0,
  LINES_SHIFT = 6,
  CREDITS_HDMA_ENTRIES = 3;
// Sprites 81:D4E8: two OBJ parts (scene_sprite_parts: offset word, picture word each),
// mirrored for a negative scene (X C0 - base, the H flip); both sprites large.
const SCENE_MIRROR_X = 0xc0,
  SPRITE_PARTS = 2,
  SPRITE_ENTRY_BYTES = 4;
// The mirrored picture 81:CF79: the 30 rows of 32 words swap their halves with the H
// flip; 780 bytes go to VRAM 0000.
const PICTURE_ROWS = 0x1e,
  ROW_BYTES = 0x40,
  HALF_ROW_WORDS = 0x10,
  ROW_MIRROR = 0x3e,
  PICTURE_BYTES = 0x780;

const swap = (value) => ((value << BYTE_BITS) | (value >>> BYTE_BITS)) & WORD_MASK;

// Scene tables of bank 81 by name (src/data/tables.mjs); a scene index outside a
// table stops at the frontier.
export const cutsceneTables = (mem) =>
  decodeOnce(mem, 'cutscene', (image) => {
    const tables = {};
    for (const [key, name] of [
      ['audioModes', 'scene_audio_modes'],
      ['sounds', 'scene_sounds'],
      ['targets', 'scene_targets'],
      ['steps', 'scene_steps'],
      ['endSteps', 'scene_end_steps'],
      ['frames', 'scene_frames'],
      ['endFrames', 'scene_end_frames'],
      ['spriteBases', 'scene_sprite_bases'],
      ['animationCalls', 'scene_animation_calls'],
      ['windowHdma', 'scene_window_hdma'],
      ['engineDisplacements', 'scene_displacements_d022'],
      ['pitchDisplacements', 'scene_displacements_d0fd'],
      ['spriteParts', 'scene_sprite_parts'],
    ]) {
      const values = tableEntries(image, name);
      tables[key] = (index) => {
        const value = values[index];
        if (value === undefined) taskStop('cutscene_table_index_frontier', { table: name, index });
        return value;
      };
    }
    return Object.freeze(tables);
  });
// The scene number without the mirror bit, the index of the scene tables.
export const sceneIndex = (wram) => ((cutsceneState(wram).scene << 1) & WORD_MASK) >>> 1;
const mirrored = (wram) => (cutsceneState(wram).scene & WORD_SIGN) !== 0;

// Fill the text map with the priority tile 0 and set up the TM H-DMA.
export function fillTextMap(m) {
  const { mem, video } = m;
  for (let at = MAP_BYTES - 2; at >= 0; at -= 2)
    cutsceneBuffer(mem, 'textMap').setWord(at, TILE_PRIORITY);
  cutsceneBuffer(mem, 'layerTable').setWord(0, (SCENE_LAYERS << BYTE_BITS) | TM_TOP_LINES);
  cutsceneBuffer(mem, 'layerTable').setWord(TM_LINES_OFFSET + 2 + TM_LINE_PAIRS_LAST, 0);
  for (let at = TM_LINE_PAIRS_LAST; at >= 0; at -= 2)
    cutsceneBuffer(mem, 'layerTable').setWord(TM_LINES_OFFSET + at, TM_LINE);
  video.transfer(TM_CHANNEL, { to: 'mainLayers', source: cutsceneBufferAddress('layerTable') }, [
    'source',
    'mode',
    'target',
    'bank',
  ]);
}

// The two sprites of the scene at base (X in the low byte, Y in the high byte).
export function drawSprites(m, base) {
  const state = cutsceneState(m.wram);
  const { mem, wram } = m,
    t = cutsceneTables(mem);
  let x = base,
    flip = 0;
  if (mirrored(wram)) {
    flip = TILE_H_FLIP;
    // Only the low byte is mirrored.
    x = (x & ~BYTE_MASK) | ((SCENE_MIRROR_X - x) & BYTE_MASK);
  }
  for (let part = SPRITE_PARTS - 1; part >= 0; part--) {
    let offset = t.spriteParts(part * 2);
    if (mirrored(wram)) offset = ((offset ^ BYTE_MASK) + 1) & WORD_MASK;
    state.writeSprite(part * SPRITE_ENTRY_BYTES, offset + x);
    state.writeSprite(part * SPRITE_ENTRY_BYTES + 2, t.spriteParts(part * 2 + 1) ^ flip);
  }
  state.writeSizes(OAM_HIGH_ALL_LARGE & NIBBLE_MASK);
}

// Swap the halves of every picture row with the H flip and send the picture to VRAM
// 0000.
export function sendMirroredPicture(m) {
  const { mem, video } = m;
  for (let row = PICTURE_ROWS - 1; row >= 0; row--)
    for (let n = 0, at = row * ROW_BYTES; n < HALF_ROW_WORDS; n++, at += 2) {
      const left = cutsceneBuffer(mem, 'picture').word(at) ^ TILE_H_FLIP,
        mirror = at ^ ROW_MIRROR,
        right = cutsceneBuffer(mem, 'picture').word(mirror) ^ TILE_H_FLIP;
      cutsceneBuffer(mem, 'picture').setWord(mirror, left);
      cutsceneBuffer(mem, 'picture').setWord(at, right);
    }
  const words = [];
  for (let at = 0; at < PICTURE_BYTES; at += 2) words.push(cutsceneBuffer(mem, 'picture').word(at));
  video.setVramWords(0, words);
}

// The sprites shaken by the displacement step of a table; the displacement also
// scrolls BG1 (shared by the engine and the pitch scene).
function shake(m, table, mask, step) {
  const state = cutsceneState(m.wram);
  const { wram } = m,
    displacement = table(step) & mask,
    base =
      (((-displacement & BYTE_MASK) << BYTE_BITS) +
        cutsceneTables(m.mem).spriteBases(sceneIndex(wram))) &
      WORD_MASK;
  drawSprites(m, base);
  state.scrollY = displacement;
  return displacement;
}
// The H-DMA line scroll terms: the scroll of the first line and the step per line.
function lineScrollTerms(wram, bias) {
  const state = cutsceneState(wram);
  const position = state.position;
  let scroll = position >>> POSITION_SCROLL_SHIFT,
    step = ((position + bias) & WORD_MASK) >>> NIBBLE_BITS;
  if (mirrored(wram)) {
    scroll ^= SCROLL_MIRROR;
    step = -step & WORD_MASK;
  }
  return { scroll: (scroll & BYTE_MASK) << BYTE_BITS, step };
}
function enableLineScroll(video, channels) {
  video.transfer(SCROLL_CHANNEL, { to: 'bg2Scroll', source: cutsceneBufferAddress('lineScroll') }, [
    'mode',
    'target',
    'bank',
  ]);
  video.enableHdma(channels);
}
// BG2 scrolled up by 8 - speed, and the first H-DMA entry of speed - 6 lines.
function scrollHead(m) {
  const state = cutsceneState(m.wram);
  const { mem, video } = m,
    speed = state.speed;
  video.setVerticalScroll(BG_2, (HEAD_SCROLL_Y - speed) & BYTE_MASK);
  let lines = (speed - HEAD_LINES_OFFSET) & BYTE_MASK;
  if (lines === 0 || lines & 0x80) lines = 1; // magic-number-ok: bit 7, the sign of the 8-bit count
  cutsceneBuffer(mem, 'lineScroll').setByte(0, lines);
  cutsceneBuffer(mem, 'lineScroll').setByte(1, 0);
  cutsceneBuffer(mem, 'lineScroll').setByte(2, 0);
}

// 81:CFCC: engine sound and shaking sprites.
function animateEngine(m) {
  const state = cutsceneState(m.wram);
  if ((state.random & ENGINE_SOUND_FRAMES_MASK) === 0) {
    m.sound(APU_COMMAND_SOUND_VOICES, ENGINE_VOICES);
    const speed = state.speed,
      levels = ((((speed & SPEED_VOLUME_BITS) << NIBBLE_BITS) & WORD_MASK) | speed) << 2,
      // The second shift's carry goes into the sum.
      carry = (levels >>> WORD_BITS) & 1;
    m.sound(APU_COMMAND_SOUND_VOLUME, ((levels & 0xff00) + ENGINE_SOUND + carry) & WORD_MASK); // magic-number-ok: the high byte
  }
  const step = (state.position >>> ENGINE_STEP_SHIFT) & ENGINE_STEPS_MASK;
  shake(m, cutsceneTables(m.mem).engineDisplacements, ENGINE_DISPLACEMENT_MASK, step);
}
// 81:D02A: a sound whose pitch follows the shaking, over the per-line BG2 scroll.
function animatePitch(m) {
  const state = cutsceneState(m.wram);
  const { mem, wram, video } = m;
  m.sound(APU_COMMAND_SOUND_VOICES, PITCH_VOICES);
  m.sound(APU_COMMAND_SOUND_VOLUME, PITCH_SOUND);
  const terms = lineScrollTerms(wram, LINE_STEP_BIAS);
  video.transfer(SCROLL_CHANNEL, { source: cutsceneBufferAddress('lineScroll') }, ['source']);
  video.setVerticalScroll(BG_2, PITCH_BG2_SCROLL_Y);
  cutsceneBuffer(mem, 'lineScroll').setByte(0, PITCH_TOP_LINES);
  cutsceneBuffer(mem, 'lineScroll').setByte(1, terms.scroll >>> BYTE_BITS);
  cutsceneBuffer(mem, 'lineScroll').setByte(2, 0);
  let scroll = terms.scroll,
    at = 0;
  for (let n = 0; n < PITCH_LINES; n++, at += HDMA_ENTRY_BYTES) {
    cutsceneBuffer(mem, 'lineScroll').setWord(HDMA_ENTRY_BYTES + at, 1);
    scroll = (scroll + terms.step) & WORD_MASK;
    cutsceneBuffer(mem, 'lineScroll').setWord(HDMA_ENTRY_BYTES + 1 + at, swap(scroll));
  }
  // The end mark lands one entry behind the next free one, as in the original.
  cutsceneBuffer(mem, 'lineScroll').setByte(2 * HDMA_ENTRY_BYTES + at, 0);
  enableLineScroll(video, HDMA_CHANNELS_6_7);
  const step = (state.position >>> BYTE_BITS) & PITCH_STEPS_MASK,
    displacement = shake(m, cutsceneTables(mem).pitchDisplacements, PITCH_DISPLACEMENT_MASK, step);
  m.sound(APU_COMMAND_VOICE_PITCH, ((displacement << NIBBLE_BITS) + PITCH_BASE) & WORD_MASK);
}
// 81:D160: the per-line BG2 scroll alone.
function animateLineScroll(m) {
  const state = cutsceneState(m.wram);
  const { mem, wram, video } = m,
    terms = lineScrollTerms(wram, 0);
  video.transfer(SCROLL_CHANNEL, { source: cutsceneBufferAddress('lineScroll') }, ['source']);
  scrollHead(m);
  cutsceneBuffer(mem, 'lineScroll').setByte(HDMA_ENTRY_BYTES + LINE_SCROLL_LAST_ENTRY, 0);
  let scroll = terms.scroll;
  for (let at = LINE_SCROLL_LAST_ENTRY; at !== 0; at -= HDMA_ENTRY_BYTES) {
    cutsceneBuffer(mem, 'lineScroll').setWord(at, 1);
    cutsceneBuffer(mem, 'lineScroll').setWord(1 + at, swap(scroll));
    scroll = (scroll + terms.step) & WORD_MASK;
  }
  enableLineScroll(video, HDMA_CHANNELS_6_7);
  state.scrollY = 0;
}
// 81:D11A: the portrait sprite; for its first 128 frames BG2 follows the counter.
function drawPortrait(m) {
  const state = cutsceneState(m.wram);
  const { video } = m;
  let offset = state.argumentMoved;
  if (state.animationByte !== PORTRAIT_STEPS) {
    // Only the low byte of the argument replaces the offset.
    offset = (offset & ~BYTE_MASK) | state.argumentByte;
    state.animationByte = (state.animationByte + 1) & BYTE_MASK;
    video.setVerticalScroll(BG_2, state.counterByte);
  }
  // Three times the offset (the shift's carry included), in 1/256.
  const triple = ((offset << 1) & WORD_MASK) + offset + ((offset >>> (WORD_BITS - 1)) & 1);
  state.writeSprite(PORTRAIT_ENTRY, (PORTRAIT_POSITION - swap(triple & WORD_MASK)) & WORD_MASK);
  state.writeSprite(PORTRAIT_ENTRY + OAM_NAME_BYTE, PORTRAIT_TILE);
}
// 81:D146 and 81:D153: the portrait moves forward or back by one.
function movePortrait(m, delta) {
  const state = cutsceneState(m.wram);
  state.argumentMoved = (state.argument + delta) & WORD_MASK;
  state.counter = (state.counter - delta) & WORD_MASK;
  drawPortrait(m);
}

// A TM H-DMA line of the credits fade: value at the line for the count in the low six
// bits, counted from the middle outwards.
function tint(mem, count, value) {
  const flipped = (count ^ TM_LINE_MASK) & WORD_MASK,
    carry = flipped >= TM_LINE_HALF ? 1 : 0,
    line = (((flipped << 1) | carry) & TM_LINE_MASK) << 1;
  cutsceneBuffer(mem, 'layerTable').setWord(TM_LINES_OFFSET + line, value);
}
// A credits text line: its characters (from the character map) centred in the
// 32 columns from start. Returns the next text offset and the next line start
// (81:D336 and 81:D351).
function drawCreditsLine(mem, text, start) {
  // Absolute indexed reads: the offset may run on into bank 7F.
  const textByte = (offset) => cutsceneBuffer(mem, 'credits').byte(offset);
  let columns = TEXT_COLUMNS,
    end = text;
  while (textByte(end) !== 0) {
    end = (end + 1) & WORD_MASK;
    columns = (columns - 1) & WORD_MASK;
  }
  let at = ((columns & WORD_OFFSET_MASK) + start) & WORD_MASK,
    offset = text;
  for (let c = textByte(offset); c !== 0; c = textByte(offset)) {
    // The character's map byte replaces the low byte of the tile word only.
    const index = ((c - FIRST_CHARACTER) << 1) & BYTE_MASK;
    cutsceneBuffer(mem, 'textMap').setByte(at, cutsceneBuffer(mem, 'characterMap').byte(index));
    at = (at + 2) & WORD_MASK;
    offset = (offset + 1) & WORD_MASK;
  }
  return {
    text: (offset + 1) & WORD_MASK,
    start: (at + TEXT_LINE_BYTES) & MAP_ROW_MASK & WORD_MASK,
  };
}
// 81:D1F0: the credits pages with their BG3 fade lines.
function animateCredits(m) {
  const state = cutsceneState(m.wram);
  const { mem, video } = m;
  state.held = 0;
  // The channel mode and target are one 16-bit store.
  video.transfer(
    0,
    {
      to: 'vram',
      source: cutsceneBufferAddress('textMap'),
      bytes: MAP_BYTES,
      address: TEXT_MAP_VRAM,
    },
    ['address', 'modeAndTarget', 'source', 'bytes', 'increment', 'bank', 'start'],
  );
  const scroll = (state.position >>> POSITION_SCROLL_SHIFT) ^ SCROLL_MIRROR;
  video.transfer(SCROLL_CHANNEL, { source: cutsceneBufferAddress('lineScroll') }, ['source']);
  scrollHead(m);
  cutsceneBuffer(mem, 'lineScroll').setByte(HDMA_ENTRY_BYTES, CREDITS_TEXT_LINES);
  cutsceneBuffer(mem, 'lineScroll').setWord(HDMA_ENTRY_BYTES + 1, (scroll << 1) & WORD_MASK);
  cutsceneBuffer(mem, 'lineScroll').setWord(2 * HDMA_ENTRY_BYTES, 1);
  cutsceneBuffer(mem, 'lineScroll').setWord(2 * HDMA_ENTRY_BYTES + 1, scroll);
  cutsceneBuffer(mem, 'lineScroll').setByte(CREDITS_HDMA_ENTRIES * HDMA_ENTRY_BYTES, 0);
  enableLineScroll(video, HDMA_CHANNELS_5_7);
  state.scrollY = 0;
  if (state.counter === 0) {
    // A new page: its line count, then the lines centred around map offset 380.
    state.counter = CREDITS_PAGE_FRAMES;
    fillTextMap(m);
    let text = state.animationStep;
    const header = cutsceneBuffer(mem, 'credits').word(text);
    if ((header & BYTE_MASK) === 0) return;
    let lines = header & BYTE_MASK,
      start = (CREDITS_CENTRE - (lines << LINES_SHIFT)) & WORD_MASK;
    text = (text + 1) & WORD_MASK;
    do {
      ({ text, start } = drawCreditsLine(mem, text, start));
      lines = (lines - 1) & BYTE_MASK;
    } while (lines !== 0);
    state.animationStep = text;
    return;
  }
  const counter = (state.counter - 1) & WORD_MASK;
  state.counter = counter;
  if (counter >= CREDITS_FADE_IN_END) {
    const count = counter - CREDITS_FADE_IN_END;
    tint(mem, count, TM_LINE_WITH_BG3);
    if (((count + TINT_SECOND_LINE) & WORD_MASK) >= TM_LINES)
      tint(mem, (count + TINT_SECOND_LINE) & WORD_MASK, TM_LINE_WITH_BG3);
    return;
  }
  if (counter >= TM_LINES) return;
  tint(mem, counter, TM_LINE);
  if (((counter + TINT_SECOND_LINE) & WORD_MASK) >= TM_LINES)
    tint(mem, (counter + TINT_SECOND_LINE) & WORD_MASK, TM_LINE);
}

// The animations of the table scene_animation_calls , by their bank 81 address.
export const CUTSCENE_ANIMATIONS = new Map([
  [0xcfcc, animateEngine],
  [0xd02a, animatePitch],
  [0xd160, animateLineScroll],
  [0xd146, (m) => movePortrait(m, 1)],
  [0xd153, (m) => movePortrait(m, -1)],
  [0xd1f0, animateCredits],
]);
// Run the animation of the current scene (81:CF72, table scene_animation_calls).
export function animateCutscene(m) {
  const handler = cutsceneTables(m.mem).animationCalls(sceneIndex(m.wram)),
    run = CUTSCENE_ANIMATIONS.get(handler);
  if (!run)
    taskStop('main_scene_animation_frontier', { pc: 0x81cf76, target: ANIMATION_BANK | handler });
  run(m);
}
