import { windowScreenState } from '../state/window-screen.mjs';
import { gameFrameState } from '../state/game-frame.mjs';
import { frameJobsState } from '../state/frame-jobs.mjs';
import { gloveState } from '../state/glove.mjs';
import { cameraState } from '../state/camera.mjs';
import { cameraScrollingState } from '../state/camera-scrolling.mjs';
import { animationState } from '../state/animation.mjs';
import { cutsceneState } from '../state/cutscene.mjs';
import { roomTransitionState } from '../state/room-transition.mjs';
import { paletteState, PALETTE_CAPACITY } from '../state/palettes.mjs';
import { noticeState } from '../state/notices.mjs';
// Build the game screen, including Jake's status bar and the loaded window style.
// Before a room is entered the game screen is built from scratch: mode 1 with its
// map and character bases behind forced blank, the glove, camera, palettes, object
// slots (OAM cleared by DMA), the font and window style tiles, the window map, the
// task scheduler and the sound state are reset, the game NMI is installed and
// enabled.
import { objectTable } from '../state/objects.mjs';
import { setNmiCallback } from '../system/nmi.mjs';
import { drawJakeStateBar } from './state-bar.mjs';
import {
  NMITIMEN,
  NMITIMEN_AUTO_JOYPAD,
  NMITIMEN_NMI_ENABLE,
  MEMSEL,
} from '../constants/hardware-registers.mjs';
import { setGameScreenOff } from '../platform/display.mjs';
import { clearScreenShadows } from '../platform/screen-shadows.mjs';
import {
  fillSpriteTable,
  resetTextLayerScroll,
  sendTextFont,
  setUpGameLayers,
  setUpMapChannel,
  setUpPaletteChannel,
  showGameLayers,
  showGameTextLayer,
} from '../platform/game-screen-video.mjs';
import { WORD_BITS, WORD_MASK } from '../constants/bits.mjs';
import { showWindowStyle } from '../platform/window-styles.mjs';
import { streamReference, streamSource } from '../content/packed-streams.mjs';
import { clearTextTiles } from '../platform/frame-uploads.mjs';
import { loadWindowMap } from '../platform/window-map.mjs';

const EMPTY_LIST = WORD_MASK - 1,
  NONE = WORD_MASK;
// The game NMI handler (proof/replay/main-game-nmi.mjs).
const GAME_NMI = 0x80c152;
// Original instructions of the CPU register writes, the sites of the device model.
const MEMSEL_SITE = 0x80962d,
  NMI_OFF_SITE = 0x809630,
  NMI_ON_SITE = 0x809671;
// MEMSEL 1: fast ROM access in banks 80-FF.
const FAST_ROM = 1;
// The glove starts at screen pixel 128 (the high byte of its position words).
const GLOVE_START = 0x8000;
// 81:A772: 64 object VRAM slots, chained in steps of 2 from slot 2 to slot EE, skip the
// lower tile row of 16x16 sprites.
const OBJECT_TILE_SLOTS = 0x40,
  TILE_SLOT_LAST = 0xee,
  TILE_SLOT_LOWER_ROW = 0x10,
  TILE_SLOT_FIRST = 2;
// 81:AB2C: the first window text tile (after the font and the style's tiles) and window
// style.
const WINDOW_FIRST_TILE = 0x27,
  FIRST_WINDOW_STYLE = 0;

// Mode 1, the BG map and character bases, and the screen off through the shadows
// (81:B064).
function setUpGameVideo(wram, video) {
  setUpGameLayers(video);
  const state = gameFrameState(wram);
  clearScreenShadows(wram);
  setGameScreenOff(state);
  state.fade = 0;
}
// The glove stops at its start position without kind or target.
function resetGlove(wram) {
  const glove = gloveState(wram);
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
  setUpMapChannel(video);
}
// The scene palette slots free, the palette channel set up, the palette request and
// both palette cycles reset (81:8CB9 with 81:8000); without video see
// setUpPaletteChannel.
export function resetScenePalettes(wram, video = null) {
  const state = paletteState(wram);
  state.sceneCount = 0;
  for (let n = PALETTE_CAPACITY.scene - 1; n >= 0; n--) state.writeSceneSlot(n * 2, NONE);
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
  fillSpriteTable(video);
  state.drawIndex = EMPTY_LIST;
  state.uploadIndex = EMPTY_LIST;
  state.freeCount = OBJECT_TILE_SLOTS;
  state.freeHead = TILE_SLOT_FIRST;
  for (let x = TILE_SLOT_LAST; x >= 0; x -= 2) {
    const next = x + 2;
    state.writeNext(x, next + (next & TILE_SLOT_LOWER_ROW));
  }
}
// No current song, sound set or voices (81:EF26).
function resetMusic(wram) {
  const state = cutsceneState(wram);
  state.music = NONE;
  state.loadedSoundSet = 0;
  state.soundVoices = 0;
}

// The window map (81:A9B2): the stream WINDOW_MAP_SOURCE names (its index, in the bank
// of WINDOW_MAP_SOURCE_BANK) loaded by the platform, then Jake's state bar.
// m: {mem, wram, port}.
export function unpackWindowMap(m) {
  const { mem, wram } = m,
    state = windowScreenState(wram);
  loadWindowMap(
    mem,
    streamSource(mem, state.source | (state.sourceBank << WORD_BITS)),
    state.sourceBank,
  );
  drawJakeStateBar(m);
}
// Load the window style unless it is loaded (81:AA9C): the platform shows its tiles
// and colours, then the window map follows from the source after the style.
export function loadWindowStyle(m, style) {
  const { mem, wram, video } = m,
    state = windowScreenState(wram);
  if (style === state.manager.loadedStyle) return;
  state.manager.loadedStyle = style;
  state.styleArgument = style;
  const map = showWindowStyle(mem, video, style);
  state.sourceBank = map >>> WORD_BITS;
  state.source = streamReference(mem, map);
  unpackWindowMap(m);
}
// The font and its colours by DMA, DMA channels 5-7 for the text transfers, colour
// math on the backdrop and all layers, the text layer shown, no windows, the first
// window style and the window map upload (81:AB2C).
function uploadFont(m) {
  const { wram, video } = m,
    windows = windowScreenState(wram),
    state = frameJobsState(wram);
  sendTextFont(video);
  showGameTextLayer(wram);
  for (let index = windows.slots.length - 1; index >= 0; index--) windows.slots[index].active = 0;
  windows.manager.loadedStyle = NONE;
  noticeState(m.mem.wram).resetWindows();
  loadWindowStyle(m, FIRST_WINDOW_STYLE);
  windows.manager.nextTile = WINDOW_FIRST_TILE;
  state.tileUpload = 0;
  state.bufferUpload = 0;
  state.bufferReadback = 0;
  windows.manager.firstIndex = 0;
  noticeState(m.mem.wram).effectFrames = 0;
  windows.manager.lastIndex = EMPTY_LIST;
  state.mapUpload = 1;
  clearTextTiles(m.wram, m.video);
}

// Build the game screen (80:9629). m: {mem, wram, video, port}; tasks: the task API.
export function setUpGameScreen(m, tasks) {
  const { wram, video, port } = m;
  port.write(MEMSEL, FAST_ROM, 1, MEMSEL_SITE);
  port.write(NMITIMEN, 0, 1, NMI_OFF_SITE);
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
  gloveState(wram).memberMenuActive = 0;
  resetMusic(wram);
  setNmiCallback(wram, GAME_NMI);
  port.write(NMITIMEN, NMITIMEN_NMI_ENABLE | NMITIMEN_AUTO_JOYPAD, 1, NMI_ON_SITE);
  showGameLayers(wram);
  resetTextLayerScroll(video);
}
