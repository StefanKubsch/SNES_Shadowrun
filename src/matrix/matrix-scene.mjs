// Matrix scene entry, active loop and frame presentation.
// The scene is a generator: it pauses at every frame wait so the live game
// can show the frame; the other matrix code is plain functions in matrix-world.mjs
// and matrix-text.mjs. Shared frame waits, unpacking, fades, sound and input
// compose directly; frame waits come from the scene frame interface.
import { sceneFrames } from '../system/scene-frames.mjs';
import { takePadPresses } from '../system/joypad.mjs';
import { readHeldButtons } from '../platform/controller.mjs';
import { matrixRuntime } from './matrix-runtime.mjs';
import { matrixIcTemplateWord } from '../content/matrix.mjs';
import { presentMatrixFrame } from '../platform/matrix-frame.mjs';
import { clearMatrixTextMap, startMatrixWindowSplit } from '../platform/matrix-video.mjs';
import { fadeMatrixToWhite, fadeMatrixFromWhite } from '../platform/matrix-fades.mjs';
import {
  GAME_TEXT_COLUMNS,
  GAME_TEXT_LINES,
  queueSystemMessages,
  queueMatrixText,
  resetTextWindow,
  typeText,
  updateGauges,
} from './matrix-text.mjs';
import { MATRIX_TEXT } from '../data/matrix-texts.mjs';
import {
  drawObjects,
  openNodeGates,
  placePersonaAtStart,
  readNodeAhead,
  removeFinishedObjects,
  resetObjects,
  stepPersona,
  uploadMap,
  useNodeAhead,
} from './matrix-world.mjs';
import { matrixSceneState, MATRIX_SCENE } from '../state/matrix-scene.mjs';
import { MATRIX_BANK, MATRIX_BUFFERS } from '../state/matrix-bank.mjs';
import { enableNmiAndJoypad, startSceneScreen } from '../system/nmi.mjs';
import { unpack } from '../system/unpack.mjs';
import { runSceneList } from '../system/scene-list.mjs';
import { setMusicMode } from '../apu/music-mode.mjs';
import { fadeIn, fadeOut } from '../platform/display.mjs';
import { WORD_BITS, WORD_MASK } from '../constants/bits.mjs';

// Audio mode 8, the register list 81:CDB2 (it also installs the NMI callback), and the
// packed streams (src/data/lz-streams.mjs) into bank 7F: the text characters to
// 7F:0000, the back map to 7F:0216 (VRAM 2400), the 16 system maps (800 bytes each)
// and one more map to 7F:8216.
const MATRIX_AUDIO_MODE = 8,
  MATRIX_LIST = 0x81cdb2,
  TEXT_CHARACTERS_STREAM = 0x85fd38,
  BACK_MAP_STREAM = 0x89ec1b,
  SYSTEM_MAPS_STREAM = 0x89e14e,
  EXTRA_MAP_STREAM = 0x89eb4b,
  SYSTEM_MAP_SHIFT = 11;
// X jacks out: the persona leaves the grid (position 8000) and 60 frames run on.
const JACKED_OUT = 0x8000,
  JACK_OUT_FRAMES = 0x3c;
// Screen set-up: the message window split (src/platform/matrix-video.mjs). The persona
// starts as object 1 facing right with the animation 81:BE71.
const STATE_START = 2,
  PERSONA_KIND = 1,
  PERSONA_ANIMATION = 0x81be71,
  PERSONA_ANIMATION_SPEED = 8,
  DIRECTION_RIGHT = 4,
  // "FOUND X IC!" (src/content/matrix.mjs), copied for the count digit.
  IC_TEXT_BYTES = 0x10;
// The message window split, the persona at its start, the greeting, the IC text and
// both gauges.
function* setUpScreen(m, wait) {
  const state = matrixSceneState(m.mem);
  yield () => {
    const { mem, video } = m;
    startMatrixWindowSplit(mem, video);
    state.scrollY = 0;
    state.scrollX = 0;
    state.stateClock = 1;
    state.stateFrames = 1;
    state.state = STATE_START;
    state.objectType = PERSONA_KIND;
    state.animation = PERSONA_ANIMATION & WORD_MASK;
    state.animationStep = 0;
    state.animationClock = 1;
    state.animationSpeed = PERSONA_ANIMATION_SPEED;
    state.direction = DIRECTION_RIGHT;
    state.speedX = 0;
    state.speedY = 0;
    placePersonaAtStart(m);
    state.mapEdit = 0;
    resetTextWindow(m);
    state.textLines = GAME_TEXT_LINES;
    state.textColumns = GAME_TEXT_COLUMNS;
    queueMatrixText(m, MATRIX_TEXT.greeting);
    for (let n = 0; n < IC_TEXT_BYTES; n += 2)
      state.writeCountText(n, matrixIcTemplateWord(mem, n));
  };
  yield* wait();
  yield () => {
    clearMatrixTextMap(m.video);
    updateGauges(m);
  };
}

// 81:C3CA: play the matrix until the decker jacks out or the health runs out. h gives
// the game services of the main loop; no CPU return frame.
export function* playMatrix(h, events) {
  const clock = sceneFrames(h, events, 'matrix'),
    wait = () => clock.wait(m);
  let m, more, state;
  yield () => {
    m = matrixRuntime(h);
    state = matrixSceneState(m.mem);
  };
  yield () => startSceneScreen(m.wram, m.video, m.port);
  yield () => setMusicMode(m.mem, m.port, MATRIX_AUDIO_MODE);
  yield () => {
    state.copyEnd = 0;
    state.copiesPending = 0;
    runSceneList(m.mem, m.video, m.port, MATRIX_LIST);
  };
  for (const [stream, target] of [
    [TEXT_CHARACTERS_STREAM, 0],
    [BACK_MAP_STREAM, MATRIX_BUFFERS.map],
    [SYSTEM_MAPS_STREAM, MATRIX_BUFFERS.map],
    [EXTRA_MAP_STREAM, MATRIX_BUFFERS.extraMap],
  ]) {
    yield () => unpack(m.mem, stream, MATRIX_BANK, target);
    if (stream === BACK_MAP_STREAM) yield () => uploadMap(m, MATRIX_BUFFERS.map, 'far');
  }
  yield () => {
    const system = state.system;
    // The original adds with the carry its shifts leave (bit 5 of the system number).
    const carry = (system >>> (WORD_BITS - SYSTEM_MAP_SHIFT)) & 1;
    state.map = (system << SYSTEM_MAP_SHIFT) + MATRIX_BUFFERS.map + carry;
    uploadMap(m, state.map, 'near');
    resetTextWindow(m);
    queueSystemMessages(m);
  };
  yield () => enableNmiAndJoypad(m.wram, m.port);
  yield* fadeIn(m.video, wait);
  do {
    yield* wait();
    yield () => (more = typeText(m));
  } while (more);
  let messages;
  yield () => {
    state.health = state.deckerHealth;
    for (const name of ['deathCounter', 'memoryShown', 'memory']) state[name] = 0;
    state.memoryLimit = state.deckerMemory;
    for (const name of ['dataBits', 'cpuBits', 'downloadBits']) state[name] = 0;
    // Without messages (the datajack path) the grid is never shown.
    messages = state.messages;
  };
  if (messages !== 0) {
    yield* fadeMatrixToWhite(m, wait);
    yield () => resetObjects(m);
    yield* setUpScreen(m, wait);
    yield () => {
      openNodeGates(m, state.extraNodes);
      scrollToPersona(m);
      drawObjects(m);
    };
    yield* fadeMatrixFromWhite(m, wait);
    let jackOut = false,
      alive = true;
    do {
      yield* wait();
      yield () => {
        takePadPresses(m.wram);
        updateGauges(m);
        typeText(m);
        scrollToPersona(m);
        stepPersona(m);
        useNodeAhead(m);
        readNodeAhead(m);
        removeFinishedObjects(m);
        drawObjects(m);
        jackOut = (state.padPressed & MATRIX_SCENE.jackOutButton) !== 0;
        alive = state.deathCounter !== 0;
      };
    } while (!jackOut && alive);
    yield () => {
      queueMatrixText(m, MATRIX_TEXT.jackedOut);
      state.personaX = JACKED_OUT;
      state.personaY = JACKED_OUT;
    };
    for (let frame = 0; frame < JACK_OUT_FRAMES; frame++) {
      yield* wait();
      yield () => {
        updateGauges(m);
        typeText(m);
        removeFinishedObjects(m);
        drawObjects(m);
      };
    }
  }
  yield* fadeOut(m.video, wait);
  yield () => {
    state.deckerHealth = state.healthByte;
    state.deckerDataBits = state.dataBitsByte;
    state.deckerDownloadBits = state.downloadBitsByte;
  };
}

// Keep the persona inside the screen columns and rows 60 to 90.
const SCROLL_LOW = 0x60,
  SCROLL_HIGH = 0x91;
function scrollToPersona(m) {
  const state = matrixSceneState(m.mem);
  for (const [position, scroll] of [
    ['personaX', 'scrollX'],
    ['personaY', 'scrollY'],
  ]) {
    const screen = (state[position] - state[scroll]) & WORD_MASK;
    let shift = 0;
    if (screen < SCROLL_LOW) shift = screen - SCROLL_LOW;
    if (screen >= SCROLL_HIGH) shift = screen - SCROLL_HIGH;
    state[scroll] = state[scroll] + shift;
  }
}

// Frame jobs return directly; the compatibility entry above owns the original RTL.
export function updateMatrixFrame(h) {
  const m = matrixRuntime(h),
    state = matrixSceneState(m.mem);
  presentMatrixFrame(m);
  state.padHeld = readHeldButtons(m.port);
}
