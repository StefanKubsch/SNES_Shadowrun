// Cutscene setup, playback, end transitions and frame integration.
import { sceneFrames } from '../system/scene-frames.mjs';
import { waitStatus } from '../system/wait-status.mjs';
import { playIntro } from '../intro/intro-scene.mjs';
import { heldPad, menuCreditsRunning, CREDITS_SEQUENCE } from '../game/credits.mjs';
import {
  beginPackedTextEdit,
  endPackedTextEdit,
  CREDITS_EDIT,
} from '../data/packed-text-edits.mjs';
import { sceneRuntime } from '../system/scene-runtime.mjs';
import { startSceneScreen, enableNmiAndJoypad, disableNmi } from '../system/nmi.mjs';
import { runSceneList } from '../system/scene-list.mjs';
import { unpackStream } from '../system/unpack.mjs';
import { readJoypad } from '../system/joypad.mjs';
import { loadSampleSet, setMusicMode, startSong } from '../apu/music-mode.mjs';
import { setSceneScreen } from '../video/scene-screen.mjs';
import {
  CHARACTER_MAP,
  CREDITS_BUFFER,
  SCENE_LAYERS,
  animateCutscene,
  cutsceneTables,
  drawSprites,
  fillTextMap,
  sceneIndex,
  sendMirroredPicture,
} from './cutscene-animation.mjs';
import { cutsceneState, CUTSCENE_RESOURCES, CUTSCENE_SKIP_BUTTONS } from '../state/cutscene.mjs';
import {
  BG_1,
  BG_2,
  INIDISP_FORCED_BLANK,
  MAX_BRIGHTNESS,
  OAM_BYTES,
  WINDOW_1_ENABLE,
  WINDOW_1_INVERT,
  WINDOW_HIGH_LAYER_SHIFT,
} from '../constants/ppu.mjs';
import {
  APU_COMMAND_SOUND_VOICES,
  APU_COMMAND_SOUND_VOLUME,
} from '../constants/sound-commands.mjs';
import {
  BYTE_BITS,
  BYTE_MASK,
  BYTE_SIGN,
  WORD_BITS,
  WORD_MASK,
  WORD_SIGN,
} from '../constants/bits.mjs';
import { FLAG_MEMORY_8BIT, FLAG_NEGATIVE, FLAG_ZERO } from '../constants/cpu-flags.mjs';

const INTRO_SCENE = 0x14,
  // The scene lists 81:F48D: one word per scene, lists in bank 81.
  SCENE_LISTS = 0x81f48d,
  LIST_BANK = SCENE_LISTS & ~WORD_MASK,
  // The credits: character map 85:FD38 into 7E:56A8, text 81:F2BD into 7E:62A8.
  CREDITS_CHARACTERS = 0x85fd38,
  CREDITS_TEXT = 0x81f2bd,
  // The scene window: H-DMA channel 7 writes WH0/WH1 from bank 81; window 1 inverted on
  // BG1-BG3 and OBJ, masking the scene layers on the main screen.
  WINDOW_HDMA_BANK = 0x81,
  WINDOW_CHANNEL = 7,
  HDMA_CHANNEL_7 = 0x80,
  SCENE_WINDOW = WINDOW_1_ENABLE | WINDOW_1_INVERT,
  // Sounds play on voice 0, their set loaded first (bit 15). B or Start ends a scene;
  // at its end sound 2E plays.
  SCENE_SOUND_VOICE = 1,
  LOAD_SET = WORD_SIGN,
  SKIP_BUTTONS = CUTSCENE_SKIP_BUTTONS,
  SCENE_END_SOUND = 0x2e,
  NO_MUSIC = WORD_MASK,
  // The branch of the fade poll 81:CF4C (LDA 11A3 / BNE CF4C), where the NMI arrives.
  FADE_BRANCH = 0x81cf4f,
  // The BG2 position is the scroll times 128; a mirrored scene scrolls the other way.
  POSITION_SCROLL_SHIFT = 7,
  SCROLL_MIRROR = 0x1ff;

// 81:CDF8: play the cutscene scene with its argument (A and X in the original; user
// decision 2026-11-17: callers pass them as values). h gives the game services of the
// main loop  or the frontend (intro end, credits). The intro scene composes
// the intro directly; no CPU return frame.
export function* playCutscene(h, events, scene, argument) {
  if (scene === INTRO_SCENE) return yield* playIntro(h, events);
  const clock = sceneFrames(h, events, 'cutscene');
  let m, t, n, state;
  const wait = () => clock.wait(m),
    input = () => clock.input(m);
  // The credits read the edited credit pages while their streams unpack.
  const snapshot =
    (scene & (WORD_SIGN - 1)) === CREDITS_SEQUENCE
      ? beginPackedTextEdit(h.a.mem, CREDITS_EDIT)
      : null;
  try {
    yield () => {
      m = sceneRuntime(h);
      state = cutsceneState(m.wram);
      t = cutsceneTables(m.mem);
      const { wram } = m;
      state.scene = scene;
      state.argument = argument;
      state.tileSlots = 0;
      n = sceneIndex(wram);
      startSceneScreen(wram, m.video, m.port);
      setSceneScreen(m.video);
      state.speedTarget = t.targets(n);
      state.speedStep = t.steps(n);
      const list =
        m.mem.read8(SCENE_LISTS + n * 2) | (m.mem.read8(SCENE_LISTS + n * 2 + 1) << BYTE_BITS);
      runSceneList(m.mem, m.video, m.port, LIST_BANK | list);
      if (state.scene & WORD_SIGN) sendMirroredPicture(m);
      drawSprites(m, t.spriteBases(n));
      for (const name of ['scrollY', 'counter', 'animationStep', 'speed', 'position'])
        state[name] = 0;
      unpackStream(m.mem, CREDITS_CHARACTERS, CHARACTER_MAP);
      unpackStream(m.mem, CREDITS_TEXT, CREDITS_BUFFER);
    };
  } finally {
    endPackedTextEdit(h.a.mem, snapshot);
  }
  yield () => {
    const { wram, video } = m;
    fillTextMap(m);
    video.transfer(
      WINDOW_CHANNEL,
      { to: 'windowEdges', source: (WINDOW_HDMA_BANK << WORD_BITS) | t.windowHdma(n) },
      ['source', 'mode', 'target', 'bank'],
    );
    video.enableHdma(HDMA_CHANNEL_7);
    video.setWindowAreas(
      SCENE_WINDOW | (SCENE_WINDOW << WINDOW_HIGH_LAYER_SHIFT),
      SCENE_WINDOW,
      SCENE_WINDOW,
    );
    video.setMainWindowLayers(SCENE_LAYERS);
    video.setWindowLogicBytes(0, 0);
    state.brightnessTarget = MAX_BRIGHTNESS;
    state.brightness = 0;
    const mode = t.audioModes(n);
    if (!(mode & WORD_SIGN)) setMusicMode(m.mem, m.port, mode);
    const sound = t.sounds(n);
    if (sound !== 0) {
      m.sound(APU_COMMAND_SOUND_VOICES, SCENE_SOUND_VOICE);
      loadSampleSet(m.mem, m.port, LOAD_SET | (sound & BYTE_MASK));
      m.sound(APU_COMMAND_SOUND_VOLUME, sound);
    }
    animateCutscene(m);
    enableNmiAndJoypad(wram, m.port);
  };
  // Credits from the start menu (src/game/credits.mjs) may be ended with B or Start:
  // the credits animation clears 01CA first, so the original never sees the pad;
  // for the menu's credits the pad word of the input read is kept for the check.
  let kept = 0;
  const frames = function* (count) {
    let left = count;
    do {
      yield* wait();
      yield* input();
      yield () => {
        kept = menuCreditsRunning(h.a.vm) ? heldPad(m.wram) : 0;
        animateCutscene(m);
      };
      if ((state.held | kept) & SKIP_BUTTONS) return true;
      left = (left - 1) & WORD_MASK;
    } while (!(left & WORD_SIGN));
    return false;
  };
  const skipped = yield* frames(t.frames(n));
  if (!skipped) {
    yield () => {
      state.speedStep = t.endSteps(n);
      state.speedTarget = 0;
    };
    yield* frames(t.endFrames(n));
  }
  yield () => {
    startSong(m.mem, m.port, 0);
    m.sound(APU_COMMAND_SOUND_VOLUME, SCENE_END_SOUND);
    state.brightnessTarget = 0;
  };
  // Wait until the NMI callback has faded the brightness to 0 (a recorded run polls
  // its observations instead).
  if (clock.brightnessZero) yield* clock.brightnessZero(m);
  else
    while (state.brightness !== 0) {
      const brightness = state.brightness,
        // After LDA of a nonzero byte in 8-bit mode: Z clear, N its bit 7.
        status = waitStatus(
          h,
          events,
          FLAG_NEGATIVE | FLAG_ZERO,
          FLAG_MEMORY_8BIT | (brightness & BYTE_SIGN ? FLAG_NEGATIVE : 0),
        );
      yield* clock.atBranch(FADE_BRANCH, status);
    }
  yield* wait();
  yield () => {
    const { wram, video } = m;
    disableNmi(wram, m.port);
    video.enableHdma(0);
    state.loadedSoundSet = 0;
    state.soundVoices = 0;
    state.music = NO_MUSIC;
  };
}

// Frame jobs return directly; the compatibility entry above owns the original RTL.
export function updateCutsceneFrame(h) {
  const m = sceneRuntime(h),
    state = cutsceneState(m.wram),
    { video } = m;
  video.copyToOam(CUTSCENE_RESOURCES.spriteSource, OAM_BYTES);
  let scroll = state.position >>> POSITION_SCROLL_SHIFT;
  if (state.scene & WORD_SIGN) scroll ^= SCROLL_MIRROR;
  video.setScrollBytes(BG_2, false, scroll & BYTE_MASK, scroll >>> BYTE_BITS);
  video.setScrollBytes(BG_1, true, state.scrollLow, state.scrollHigh);
  const target = state.speedTarget,
    step = state.speedStep;
  let speed = state.speed;
  if (speed < target) {
    speed = (speed + step) & WORD_MASK;
    if (speed >= target) speed = target;
  } else if (speed > target) {
    // A step past zero or below the target stops at the target.
    speed = speed >= step && speed - step >= target ? speed - step : target;
  }
  state.speed = speed;
  state.position = (speed + state.position) & WORD_MASK;
  const brightness = state.brightness,
    goal = state.brightnessTarget;
  video.setDisplay(brightness === 0 ? INIDISP_FORCED_BLANK : brightness);
  if (brightness !== goal)
    state.brightness = (brightness + (brightness > goal ? -1 : 1)) & BYTE_MASK;
  state.held = readJoypad(m.port);
}
