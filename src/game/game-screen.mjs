import { resetScenePalettes } from '../platform/scene-palettes.mjs';
import { clearPaletteSlots } from '../platform/object-palettes.mjs';
import { resetObjectTileSlots } from '../platform/object-tile-slots.mjs';
import { gameFrameState } from '../state/game-frame.mjs';
import { frameRequests } from '../platform/frame-requests.mjs';
import { gloveState } from '../state/glove.mjs';
import { cameraState } from '../state/camera.mjs';
import { cameraMaps } from '../state/camera-maps.mjs';
import { cameraScrollingState } from '../state/camera-scrolling.mjs';
import { animationState } from '../state/animation.mjs';
import { cutsceneState } from '../state/cutscene.mjs';
import { roomTransitionState } from '../state/room-transition.mjs';
// Build the game screen, including Jake's status bar and the loaded window style.
// Before a room is entered the game screen is built from scratch: mode 1 with its
// map and character bases behind forced blank, the glove, camera, palettes, object
// slots (OAM cleared by DMA), the font and window style tiles, the window map, the
// task scheduler and the sound state are reset, the game NMI is installed and
// enabled.
import { objectTable } from '../state/objects.mjs';
import { setNmiCallback } from '../system/nmi.mjs';
import { drawJakeStateBar } from './state-bar.mjs';
import { MEMSEL } from '../constants/hardware-registers.mjs';
import { setInterrupts } from '../platform/interrupts.mjs';
import { AUTO_CONTROLLER_READ, FRAME_INTERRUPT } from '../state/frame-control.mjs';
import {
  fillSpriteTable,
  prepareGameScreenLayers,
  resetTextLayerScroll,
  setUpMapChannel,
  showGameLayers,
} from '../platform/game-screen-video.mjs';
import { WORD_MASK } from '../constants/bits.mjs';
import { loadWindowScreenMap, setUpGameWindows } from '../platform/window-screen.mjs';

const NONE = WORD_MASK;
// The game NMI handler (proof/replay/main-game-nmi.mjs).
const GAME_NMI = 0x80c152;
// Original instructions of the system writes, the sites of the device model. The game
// screen sets the interrupts without the interrupt mask, as the original.
const MEMSEL_SITE = 0x80962d,
  NMI_OFF_SITE = 0x809630,
  NMI_ON_SITE = 0x809671;
// MEMSEL 1: fast ROM access in banks 80-FF.
const FAST_ROM = 1;
// The glove starts at screen pixel 128 (the high byte of its position words).
const GLOVE_START = 0x8000;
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
  cameraMaps(wram).uploadHeld[0] = 0;
  setUpMapChannel(video);
}
// The object and palette slots free, the OAM filled from 81:A7FB by DMA, the draw
// list empty and the object VRAM slots linked into the free list (81:A772).
export function resetObjectSlots(wram, video) {
  const state = animationState(wram);
  state.jobs = 0;
  clearPaletteSlots(wram);
  objectTable(wram).kind.fill(NONE);
  fillSpriteTable(video);
  resetObjectTileSlots(state);
}
// No current song, sound set or voices (81:EF26).
function resetMusic(wram) {
  const state = cutsceneState(wram);
  state.music = NONE;
  state.loadedSoundSet = 0;
  state.soundVoices = 0;
}

// Restore the window backdrop, then draw Jake's current status over it.
export function unpackWindowMap(m) {
  loadWindowScreenMap(m.mem, m.wram);
  drawJakeStateBar(m);
}
// Build the game screen (80:9629). m: {mem, wram, video, port}; tasks: the task API.
export function setUpGameScreen(m, tasks) {
  const { wram, video, port } = m;
  port.write(MEMSEL, FAST_ROM, 1, MEMSEL_SITE);
  setInterrupts(port, 0, NMI_OFF_SITE);
  prepareGameScreenLayers(wram, video);
  gameFrameState(wram).fade = 0;
  frameRequests(wram).portraitRequest[0] = NONE;
  resetGlove(wram);
  resetCamera(wram, video);
  resetScenePalettes(wram, video);
  clearPaletteSlots(wram);
  resetObjectSlots(wram, video);
  setUpGameWindows(m, drawJakeStateBar);
  tasks.reset();
  roomTransitionState(wram).request = NONE;
  gloveState(wram).memberMenuActive = 0;
  resetMusic(wram);
  setNmiCallback(wram, GAME_NMI);
  setInterrupts(port, FRAME_INTERRUPT | AUTO_CONTROLLER_READ, NMI_ON_SITE);
  showGameLayers(wram);
  resetTextLayerScroll(video);
}
