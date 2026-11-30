import { windowScreenState } from '../state/window-screen.mjs';
import { gameFrameState } from '../state/game-frame.mjs';
import { frameJobsState, FRAME_BUFFERS } from '../state/frame-jobs.mjs';
import { gloveState } from '../state/glove.mjs';
import { cameraState } from '../state/camera.mjs';
import { cameraScrollingState } from '../state/camera-scrolling.mjs';
import { animationState } from '../state/animation.mjs';
import { cutsceneState } from '../state/cutscene.mjs';
import { roomTransitionState } from '../state/room-transition.mjs';
import { workspaceMemory } from '../state/workspace.mjs';
import { paletteState, PALETTE_CAPACITY } from '../state/palettes.mjs';
import { noticeState } from '../state/notices.mjs';
import { writeStateByte } from '../state/objects.mjs';
// The game screen set-up (lifted from 80:9629 with 81:B064, 80:8FB3, 80:BC1A,
// 81:891A, 81:8CB9, 81:8000, 81:A840, 81:A772, 81:AB2C, 81:AA9C, 81:A9B2, 81:A9E1,
// 80:C1A6, 80:CC44, 80:E41B, 81:EF26 and 80:C109, and Jake's state bar 81:AF1F
// from src/game/state-bar.mjs; register-level versions in
// proof/system/main-initialize.mjs, reference in proof/game-reference/game-screen.mjs).
//
// Before a room is entered the game screen is built from scratch: mode 1 with its
// map and character bases behind forced blank, the glove, camera, palettes, object
// slots (OAM cleared by DMA), the font and window style tiles, the window map, the
// task scheduler and the sound state are reset, the game NMI is installed and
// enabled.
import { objectTable } from '../state/objects.mjs';
import { setNmiCallback } from '../system/nmi.mjs';
import { videoOf } from '../video/picture-video.mjs';
import { UNPACK_7E, unpackLong, unpackStream } from '../system/unpack.mjs';
import { languageStreamSource } from '../data/language.mjs';
import { drawJakeStateBar } from './state-bar.mjs';
import {
  BBAD0,
  CGDATA,
  DMA_CHANNEL_STRIDE,
  DMAP0,
  NMITIMEN,
  NMITIMEN_AUTO_JOYPAD,
  NMITIMEN_NMI_ENABLE,
  MEMSEL,
  RDVRAMH,
} from '../constants/hardware-registers.mjs';
import {
  BG_1,
  BG_2,
  BG_3,
  BGMODE_BG3_PRIORITY,
  BGMODE_MODE_1,
  BGSC_BASE_SHIFT,
  CGADSUB_BACKDROP,
  CGSWSEL_SUB_SCREEN,
  CHARACTER_BASE_STEP,
  DMAP_ONE_PORT,
  INIDISP_FORCED_BLANK,
  LAYER_BG1,
  LAYER_BG2,
  LAYER_BG3,
  LAYER_OBJ,
  OAM_BYTES,
  OAMADDH_PRIORITY_ROTATION,
  TILE_PRIORITY,
  VRAM_WORD_BYTES,
} from '../constants/ppu.mjs';
import { WRAM_BANK } from '../constants/memory-map.mjs';
import { BYTE_BITS, BYTE_MASK, NIBBLE_BITS, WORD_BITS, WORD_MASK } from '../constants/bits.mjs';

const EMPTY_LIST = WORD_MASK - 1,
  NONE = WORD_MASK,
  LONG_MASK = 0xffffff;
// VRAM word addresses of the game screen (Book I PDF 119, 2-27-5): the BG1, BG2 and
// BG3 maps and the character segments of BG1/BG2 and BG3.
const BG1_MAP_VRAM = 0x7000,
  BG2_MAP_VRAM = 0x7400,
  BG3_MAP_VRAM = 0x7800,
  BG12_CHARACTER_VRAM = 0x1000,
  BG3_CHARACTER_VRAM = 0x5000;
const screenBase = (vram) => (vram * VRAM_WORD_BYTES) >> BGSC_BASE_SHIFT,
  characterSegment = (vram) => (vram * VRAM_WORD_BYTES) / CHARACTER_BASE_STEP;
// DMA channels of the game screen: 1 VRAM records, 2 the OAM, 3 the map edges, 4 the
// palettes, 5 the text mask readback, 6 the text tile clear, 7 WRAM copies to VRAM.
// Channel set-ups that leave the source word open take bank 7E.
const RECORD_CHANNEL = 1,
  OAM_CHANNEL = 2,
  MAP_CHANNEL = 3,
  PALETTE_CHANNEL = 4,
  READBACK_CHANNEL = 5,
  CLEAR_CHANNEL = 6,
  WRAM_COPY_CHANNEL = 7,
  WRAM_SOURCE = WRAM_BANK << WORD_BITS,
  NO_SITES = {};
// The game NMI handler (proof/replay/main-game-nmi.mjs) and the game's main screen layers.
const GAME_NMI = 0x80c152,
  GAME_LAYERS = LAYER_BG1 | LAYER_BG2 | LAYER_OBJ;
// Original instructions of the CPU register writes, the sites of the device model.
const MEMSEL_SITE = 0x80962d,
  NMI_OFF_SITE = 0x809630,
  HDMA_OFF_SITE = 0x809633,
  NMI_ON_SITE = 0x809671,
  VRAM_READ_SITE = 0x81aa8e;
// MEMSEL 1: fast ROM access in banks 80-FF.
const FAST_ROM = 1;
// The glove starts at screen pixel 128 (the high byte of its position words).
const GLOVE_START = 0x8000;
// 81:A772: the byte at 81:A7FB fills the OAM; 64 object VRAM slots, chained in
// steps of 2 from slot 2 to slot EE, skip the lower tile row of 16x16 sprites.
const OAM_FILL_SOURCE = 0x81a7fb,
  OBJECT_VRAM_SLOTS = 0x40,
  VRAM_SLOT_LAST = 0xee,
  VRAM_SLOT_LOWER_ROW = 0x10,
  VRAM_SLOT_FIRST = 2;
// 81:AB2C: the font (2 bits per pixel) and its colours from bank 95, the zero source
// of the text tile clear, the first window tile (above the backgrounds), the windows.
const FONT_SOURCE = 0x95f160,
  FONT_BYTES = 0x170,
  FONT_COLOURS_SOURCE = 0x95f140,
  FONT_COLOURS_BYTES = 0x30,
  TEXT_CLEAR_SOURCE = 0x81ac8c,
  WINDOW_FIRST_TILE = TILE_PRIORITY | 0x27,
  FIRST_WINDOW_STYLE = 0;
// 81:AA9C: the window styles at 80:FFAD (three bytes apart): the packed tiles' word
// and bank, the colours' word and bank; the tiles follow the font in VRAM, six colour
// bytes go to CGRAM from colour 13. The original keeps the style in direct page D8.
const WINDOW_STYLES = 0x80ffad,
  STYLE_BYTES = 3,
  STYLE_TILES_BANK = 2,
  STYLE_COLOURS = 3,
  STYLE_COLOURS_BANK = 5,
  WINDOW_TILES_VRAM = BG3_CHARACTER_VRAM + FONT_BYTES / VRAM_WORD_BYTES,
  WINDOW_COLOURS_FIRST = 0x0d,
  WINDOW_COLOUR_BYTES = 6;
// 81:A9B2: the window map words get the tile bias 2017, carried from word to word.
const WINDOW_MAP_LAST_WORD_OFFSET = 0x73e,
  WINDOW_MAP_TILE_BIAS = 0x2017;
// 81:A9E1: text tiles are cleared in chunks of at most 1400 bytes; the window map
// fills 0740 bytes of the BG3 map; the readback takes 16 bytes of text mask.
const TEXT_TILE_CHUNK = 0x1400,
  WINDOW_MAP_BYTES = 0x740,
  TEXT_READBACK_BYTES = 0x10;

const readWord = (mem, at) =>
  mem.read8(at & LONG_MASK) | (mem.read8((at + 1) & LONG_MASK) << BYTE_BITS);
// Mode 1, the BG map and character bases, and the screen blanked through the shadows
// (81:B064).
function setUpGameVideo(wram, video) {
  video.setBgMode(BGMODE_MODE_1 | BGMODE_BG3_PRIORITY);
  video.setObjectSelectByte(0);
  video.setMapBase(BG_1, screenBase(BG1_MAP_VRAM));
  video.setMapBase(BG_2, screenBase(BG2_MAP_VRAM));
  video.setMapBase(BG_3, screenBase(BG3_MAP_VRAM));
  const bg12 = characterSegment(BG12_CHARACTER_VRAM);
  video.setCharacterBases(BG_1, bg12 | (bg12 << NIBBLE_BITS));
  video.setCharacterBases(BG_3, characterSegment(BG3_CHARACTER_VRAM));
  const state = gameFrameState(wram);
  state.mainLayers = 0;
  state.subLayers = 0;
  state.brightness = INIDISP_FORCED_BLANK;
  state.fade = 0;
  state.windowLayers = 0;
  state.hdmaChannels = 0;
}
// The glove stops at its start position without kind or target.
function resetGlove(wram) {
  const glove = gloveState(workspaceMemory(wram));
  glove.speedX = 0;
  glove.speedY = 0;
  glove.x = GLOVE_START;
  glove.y = GLOVE_START;
  glove.kind = 0;
  glove.limitKind = 0;
  glove.targetTag = NONE;
}
// No player object, camera motion or pending map edge uploads.
function resetCamera(wram, video) {
  const camera = cameraState(wram),
    edges = cameraScrollingState(wram);
  camera.player = NONE;
  camera.x = 0;
  camera.y = 0;
  camera.speedX = 0;
  camera.speedY = 0;
  edges.columnEdge.pending = 0;
  edges.rowEdge.pending = 0;
  frameJobsState(wram).mapHeld = 0;
  video.setUpDma([[MAP_CHANNEL, { to: 'vram', source: WRAM_SOURCE }]], ['mode', 'target', 'bank']);
}
// The scene palette slots free, DMA channel 4 for CGRAM, the palette request and
// both palette cycles reset (81:8CB9 with 81:8000). Without video (the scene load
// 81:A117 runs it with data bank 7E), the channel's mode and B-bus target bytes land in
// WRAM at the register addresses 7E:4340 and 7E:4341 instead of the hardware.
export function resetScenePalettes(wram, video = null) {
  const state = paletteState(wram);
  state.sceneCount = 0;
  for (let n = PALETTE_CAPACITY.scene - 1; n >= 0; n--) state.writeSceneSlot(n * 2, NONE);
  if (video) video.setUpDma([[PALETTE_CHANNEL, { to: 'cgram' }]], ['mode', 'target']);
  else {
    const channel = PALETTE_CHANNEL * DMA_CHANNEL_STRIDE;
    writeStateByte(wram, DMAP0 + channel, DMAP_ONE_PORT);
    writeStateByte(wram, BBAD0 + channel, CGDATA & BYTE_MASK);
  }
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
// The palette upload list empty and the object palette slots unset (81:A840).
export function clearPaletteSlots(wram) {
  const state = paletteState(wram);
  state.uploadBytes = 0;
  for (let n = 0; n < PALETTE_CAPACITY.objects; n++) state.writeObjectSlot(2 * n, NONE);
}
// The object and palette slots free, the OAM filled from 81:A7FB by DMA, the draw
// list empty and the object VRAM slots linked into the free list (81:A772).
export function resetObjectSlots(wram, video) {
  const state = animationState(wram);
  state.jobs = 0;
  clearPaletteSlots(wram);
  objectTable(wram).kind.fill(NONE);
  const v = videoOf(video);
  v.setUpDma([[RECORD_CHANNEL, { to: 'vram' }]], ['mode', 'target']);
  v.transfer(
    OAM_CHANNEL,
    {
      to: 'oam',
      fixed: true,
      source: OAM_FILL_SOURCE,
      bytes: OAM_BYTES,
      address: OAMADDH_PRIORITY_ROTATION << BYTE_BITS,
    },
    ['target', 'bytes', 'source', 'bank', 'mode', 'address', 'start'],
  );
  v.setUpDma([[OAM_CHANNEL, { to: 'oam', source: WRAM_SOURCE }]], ['mode', 'bank']);
  state.drawIndex = EMPTY_LIST;
  state.uploadIndex = EMPTY_LIST;
  state.freeCount = OBJECT_VRAM_SLOTS;
  state.freeHead = VRAM_SLOT_FIRST;
  for (let x = VRAM_SLOT_LAST; x >= 0; x -= 2) {
    const next = x + 2;
    state.writeNext(x, next + (next & VRAM_SLOT_LOWER_ROW));
  }
}
// No current song, sound set or voices (81:EF26).
function resetMusic(wram) {
  const state = cutsceneState(wram);
  state.music = NONE;
  state.loadedSoundSet = 0;
  state.soundVoices = 0;
}

// Unpack the stream at source into bank 7E at target; returns its output length.
function unpackWithLength(mem, source, target) {
  const length = readWord(mem, languageStreamSource(mem, source));
  unpackStream(mem, source, target);
  return length;
}
// The window map (81:A9B2): unpack it from WINDOW_MAP_SOURCE into its buffer (80:9F49,
// with the bank word of WINDOW_MAP_SOURCE_BANK, leaving the unpacker's direct page
// state) and add the tile bias to every word from the last down, each addition taking
// the carry of the one before; then Jake's state bar. m: {mem, wram, port}. Game state
// only (user decision 2026-11-17): the registers the original leaves are produced by
// the register-level reference in proof/system/native-render-unpack.mjs.
export function unpackWindowMap(m) {
  const { mem, wram } = m,
    state = windowScreenState(wram);
  unpackLong(mem, state.source, state.sourceBank, FRAME_BUFFERS.windowMap, UNPACK_7E);
  let carry = 0;
  for (let x = WINDOW_MAP_LAST_WORD_OFFSET; x >= 0; x -= 2) {
    const sum = state.readMap(x) + WINDOW_MAP_TILE_BIAS + carry;
    state.writeMap(x, sum);
    carry = sum >>> WORD_BITS;
  }
  drawJakeStateBar(m);
}
// Load the window style unless it is loaded (81:AA9C): its tiles after the font by
// DMA, its six colour bytes into CGRAM, then the window map from the style's source.
export function loadWindowStyle(m, style) {
  const { mem, wram, video } = m,
    state = windowScreenState(wram);
  if (style === state.manager.loadedStyle) return;
  state.manager.loadedStyle = style;
  state.styleArgument = style;
  const entry = WINDOW_STYLES + ((style * STYLE_BYTES) & WORD_MASK);
  const tiles =
    (mem.read8((entry + STYLE_TILES_BANK) & LONG_MASK) << WORD_BITS) | readWord(mem, entry);
  video.transfer(
    WRAM_COPY_CHANNEL,
    {
      to: 'vram',
      bytes: unpackWithLength(mem, tiles, FRAME_BUFFERS.windowMap),
      source: FRAME_BUFFERS.windowMap,
      address: WINDOW_TILES_VRAM,
    },
    ['bytes', 'source', 'address', 'increment', 'start'],
  );
  const bank = mem.read8((entry + STYLE_COLOURS_BANK) & LONG_MASK);
  state.sourceBank = bank;
  let at = readWord(mem, entry + STYLE_COLOURS);
  const colours = [];
  for (let n = 0; n < WINDOW_COLOUR_BYTES; n++) {
    colours.push(mem.read8((bank << WORD_BITS) | at));
    at = (at + 1) & WORD_MASK;
  }
  video.setColourBytes(WINDOW_COLOURS_FIRST, colours);
  state.source = at;
  unpackWindowMap(m);
}
// The pending text uploads (81:A9E1): a chunk of the text tile clear, the window map,
// the text buffer, and the readback of text mask bytes from VRAM.
export function runTextUploads(m) {
  const { wram, video, port } = m,
    state = frameJobsState(wram);
  if (state.tileUpload !== 0) {
    let bytes = state.tileBytes;
    if (bytes > TEXT_TILE_CHUNK) {
      state.tileBytes = bytes - TEXT_TILE_CHUNK;
      bytes = TEXT_TILE_CHUNK;
    } else state.tileUpload = 0;
    const address = state.tileAddress;
    state.tileAddress = address + TEXT_TILE_CHUNK / VRAM_WORD_BYTES;
    video.clearVramChunk(TEXT_CLEAR_SOURCE, bytes, address, NO_SITES);
  }
  if (state.mapUpload !== 0) {
    video.copyWramToVram(FRAME_BUFFERS.windowMap, WINDOW_MAP_BYTES, BG3_MAP_VRAM, NO_SITES);
    state.mapUpload = 0;
  }
  if (state.bufferUpload !== 0) {
    video.copyWramToVram(FRAME_BUFFERS.textMask, state.bufferBytes, state.bufferAddress, NO_SITES);
    state.bufferUpload = 0;
  }
  if (state.bufferReadback !== 0) {
    video.transfer(
      READBACK_CHANNEL,
      {
        to: 'vramRead',
        address: state.bufferAddress,
        bytes: TEXT_READBACK_BYTES,
        source: FRAME_BUFFERS.textMask,
      },
      ['address', 'bytes', 'source', 'increment'],
    );
    // The original reads RDVRAMH once before the transfer; the value is not used. The
    // hardware port reads it, so a recorded read matches by register in any bank.
    port.read(RDVRAMH, 1, VRAM_READ_SITE);
    video.transfer(READBACK_CHANNEL, {}, ['start']);
    state.bufferReadback = 0;
  }
}
// The font and its colours by DMA, DMA channels 5-7 for the text transfers, colour
// math on the backdrop and all layers, BG3 on the main screen, no windows, the first
// window style and the window map upload (81:AB2C).
function uploadFont(m) {
  const { wram, video } = m,
    windows = windowScreenState(wram),
    state = frameJobsState(wram);
  video.transfer(
    0,
    { to: 'vram', source: FONT_SOURCE, bytes: FONT_BYTES, address: BG3_CHARACTER_VRAM },
    ['address', 'bytes', 'source', 'bank', 'target', 'increment', 'mode', 'start'],
  );
  video.transfer(
    0,
    { to: 'cgram', source: FONT_COLOURS_SOURCE, bytes: FONT_COLOURS_BYTES, address: 0 },
    ['bytes', 'source', 'bank', 'address', 'target', 'mode', 'start'],
  );
  video.setUpDma(
    [
      [WRAM_COPY_CHANNEL, { to: 'vram', source: WRAM_SOURCE }],
      [CLEAR_CHANNEL, { to: 'vram', fixed: true, source: TEXT_CLEAR_SOURCE }],
      [READBACK_CHANNEL, { to: 'vramRead', source: WRAM_SOURCE }],
    ],
    ['mode', 'target', 'bank'],
  );
  video.setColourSelect(CGSWSEL_SUB_SCREEN);
  video.setColourMathLayers(CGADSUB_BACKDROP | LAYER_OBJ | LAYER_BG3 | LAYER_BG2 | LAYER_BG1);
  gameFrameState(wram).mainLayers |= LAYER_BG3;
  for (let index = windows.slots.length - 1; index >= 0; index--) windows.slots[index].active = 0;
  windows.manager.loadedStyle = NONE;
  noticeState(m.mem).resetWindows();
  loadWindowStyle(m, FIRST_WINDOW_STYLE);
  windows.manager.nextTile = WINDOW_FIRST_TILE;
  state.mapUpload = 0;
  state.tileUpload = 0;
  state.bufferUpload = 0;
  state.bufferReadback = 0;
  windows.manager.firstIndex = 0;
  noticeState(m.mem).effectFrames = 0;
  windows.manager.lastIndex = EMPTY_LIST;
  state.mapUpload = state.mapUpload + 1;
  runTextUploads(m);
}

// Build the game screen (80:9629). m: {mem, wram, video, port}; tasks: the task API.
export function setUpGameScreen(m, tasks) {
  const { wram, video, port } = m;
  port.write(MEMSEL, FAST_ROM, 1, MEMSEL_SITE);
  port.write(NMITIMEN, 0, 1, NMI_OFF_SITE);
  video.enableHdma(0, HDMA_OFF_SITE);
  setUpGameVideo(wram, video);
  frameJobsState(wram).portraitRequest = NONE;
  resetGlove(wram);
  resetCamera(wram, video);
  resetScenePalettes(wram, video);
  clearPaletteSlots(wram);
  resetObjectSlots(wram, video);
  uploadFont(m);
  tasks.reset();
  roomTransitionState(wram).request = NONE;
  gloveState(workspaceMemory(wram)).memberMenuActive = 0;
  resetMusic(wram);
  setNmiCallback(wram, GAME_NMI);
  port.write(NMITIMEN, NMITIMEN_NMI_ENABLE | NMITIMEN_AUTO_JOYPAD, 1, NMI_ON_SITE);
  gameFrameState(wram).mainLayers |= GAME_LAYERS;
  video.setVerticalScroll(BG_3, 0);
  video.setHorizontalScroll(BG_3, 0);
}
