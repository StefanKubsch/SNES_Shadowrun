// Intro screen setup, sound transitions and playback lifecycle.
import { sceneFrames } from '../system/scene-frames.mjs';
import { playCutscene } from '../cutscene/cutscene-scene.mjs';
import { sceneRuntime } from '../system/scene-runtime.mjs';
import { startSceneScreen, enableNmiAndJoypad, disableNmi } from '../system/nmi.mjs';
import { runSceneList } from '../system/scene-list.mjs';
import { unpackStream } from '../system/unpack.mjs';
import { loadSampleSet, loadSoundDirectory, startSong } from '../apu/music-mode.mjs';
import { setSceneScreen } from '../video/scene-screen.mjs';
import { fadeIn, fadeOut } from '../video/fades.mjs';
import {
  INTRO_FAR_ANIMATION,
  INTRO_FRAME_RESTART,
  clearIntroObjects,
  drawIntroObjects,
  introTables,
  placeFirstNearObjects,
  stepIntroFrame,
} from './intro-objects.mjs';
import { introSceneState, INTRO_RESOURCES } from '../state/intro-scene.mjs';
import {
  LAYER_BG1,
  LAYER_BG2,
  LAYER_BG3,
  LAYER_OBJ,
  TILE_PRIORITY,
  WINDOW_1_ENABLE,
  WINDOW_1_INVERT,
  WINDOW_HIGH_LAYER_SHIFT,
} from '../constants/ppu.mjs';
import {
  APU_COMMAND_FADE_STEP,
  APU_COMMAND_SOUND_VOICES,
  APU_COMMAND_SOUND_VOLUME,
  APU_COMMAND_VOLUME,
  APU_COMMAND_VOLUME_TARGET,
  APU_FULL_VOLUME,
  SOUND_DIRECTORY_GAME,
  SOUND_DIRECTORY_TITLE,
} from '../constants/sound-commands.mjs';
import { BYTE_MASK, WORD_BITS, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';

// The scene lists 81:F6EF (screen) and 81:F79F (NMI callback and more).
const SCREEN_LIST = 0x81f6ef,
  SCENE_LIST = 0x81f79f;
// The packed streams (intro_unpacks): source word, bank word and target in bank 7E,
// three words an entry; a zero source ends the list.
const UNPACK_ENTRY_WORDS = 3;
// The window: H-DMA channel 7 writes WH0/WH1 from the table in 7E (the original
// copies 14 bytes, the 13 of intro_window_hdma and the byte after it); window 1
// inverted on BG1-BG3 and OBJ masks them on the main screen.
const WINDOW_TABLE_BYTES = 14,
  WINDOW_SOURCE = 0x81d687,
  // H-DMA channel 7 writes the window edges.
  WINDOW_CHANNEL = 7,
  HDMA_CHANNEL_7 = 0x80,
  WINDOW = WINDOW_1_ENABLE | WINDOW_1_INVERT,
  WINDOW_LAYERS = LAYER_BG1 | LAYER_BG2 | LAYER_BG3 | LAYER_OBJ;
// Audio: the title's fade step, sounds on voices 0 and 1 at full volume;
// the intro sound set and song, sound 0A at level 44 on voices 6 and 7; the game's
// sounds on voices 0 and 1 with their fade step .
const TITLE_FADE_STEP = 0x0a0a,
  GAME_FADE_STEP = 0x0808,
  VOICES_0_1 = 3,
  VOICE_0 = 1,
  VOICES_6_7 = 0xc0,
  INTRO_SOUND_SET = WORD_SIGN | 0x0a,
  INTRO_SONG = 3,
  INTRO_SOUND = 0x440a;
// The objects at the start: near slots 0 and 1 restart their animation, slots 2 and
// 3 are free, the far object stands at 6C/4C with no fractions.
const FREE = WORD_MASK,
  START_SLOTS = [INTRO_FRAME_RESTART, INTRO_FRAME_RESTART, FREE, FREE],
  FAR_START_X = 0x6c,
  FAR_START_Y = 0x4c;
// The loop: 300 frames; then cutscene 5 mirrored, with the X the fade out leaves
// (8-bit X counted down to FF) as its argument.
export const INTRO_FRAMES = 300,
  END_SCENE = WORD_SIGN | 5,
  END_SCENE_ARGUMENT = 0xff;

// Build the intro screen : the scene screen, the screen list, the packed
// streams , the picture map with priority tiles, the first near objects.
export function setUpIntroScene(m) {
  const state = introSceneState(m.wram);
  const { mem, wram, video, port } = m,
    t = introTables(mem);
  state.title.tileSlots = 0;
  startSceneScreen(wram, video, port);
  setSceneScreen(video);
  runSceneList(mem, video, port, SCREEN_LIST);
  for (let at = 0; ; at += UNPACK_ENTRY_WORDS) {
    const source = t.unpacks(at);
    if (source === 0) break;
    unpackStream(mem, ((t.unpacks(at + 1) & BYTE_MASK) << WORD_BITS) | source, t.unpacks(at + 2));
  }
  for (let at = 0; at < INTRO_RESOURCES.mapBytes; at += 2)
    state.writeMap(at, state.readMap(at) | TILE_PRIORITY);
  state.title.position = 0;
  placeFirstNearObjects(m);
}
// Set up the intro window H-DMA and masks .
export function setUpIntroWindow(m) {
  const state = introSceneState(m.wram);
  const { mem, video } = m;
  const edges = { to: 'windowEdges', source: INTRO_RESOURCES.window };
  video.transfer(WINDOW_CHANNEL, edges, ['source']);
  for (let n = 0; n < WINDOW_TABLE_BYTES; n++)
    state.writeWindowByte(n, mem.read8(WINDOW_SOURCE + n));
  video.transfer(WINDOW_CHANNEL, edges, ['mode', 'target', 'bank']);
  video.enableHdma(HDMA_CHANNEL_7);
  video.setWindowAreas(WINDOW | (WINDOW << WINDOW_HIGH_LAYER_SHIFT), WINDOW, WINDOW);
  video.setMainWindowLayers(WINDOW_LAYERS);
  video.setWindowLogicBytes(0, 0);
}
// The title's audio : fade step, sounds on voices 0 and 1, full volume.
export function setUpTitleAudio(m) {
  m.sound(APU_COMMAND_FADE_STEP, TITLE_FADE_STEP);
  m.sound(APU_COMMAND_SOUND_VOICES, VOICES_0_1);
  m.sound(APU_COMMAND_VOLUME, APU_FULL_VOLUME);
  m.sound(APU_COMMAND_VOLUME_TARGET, APU_FULL_VOLUME);
}
// The game's audio : no music, the game's sound directory, sounds on
// voices 0 and 1, its fade step.
export function setUpGameAudio(m) {
  const state = introSceneState(m.wram);
  const { mem, port } = m;
  state.loadedSoundSet = 0;
  state.music = 0;
  startSong(mem, port, 0);
  loadSoundDirectory(mem, port, SOUND_DIRECTORY_GAME);
  state.soundVoices = VOICES_0_1;
  m.sound(APU_COMMAND_SOUND_VOICES, VOICES_0_1);
  m.sound(APU_COMMAND_FADE_STEP, GAME_FADE_STEP);
}

// 81:DFE7: play the intro; it ends with the cutscene 81:CDF8 of its end scene.
export function* playIntro(h, events) {
  yield* introPlayback(h, events, () => playCutscene(h, events, END_SCENE, END_SCENE_ARGUMENT));
}

// Both entries share the scene; only the comparison adapter frames its ending.
function* introPlayback(h, events, ending) {
  // The original saves the status and runs with 16-bit registers in data bank 81.
  // Recorded comparisons only; live scenes take game services.
  const clock = sceneFrames(h, events, 'intro');
  let m, state;
  const wait = () => clock.wait(m),
    input = () => clock.input(m);
  yield () => {
    m = sceneRuntime(h);
    state = introSceneState(m.wram);
    const { mem, wram, port } = m;
    startSong(mem, port, 0);
    loadSoundDirectory(mem, port, SOUND_DIRECTORY_TITLE);
    clearIntroObjects(wram);
    setUpIntroScene(m);
    runSceneList(mem, m.video, port, SCENE_LIST);
    START_SLOTS.forEach((value, slot) => {
      state.objects.near.slot(slot).animation = value;
    });
    state.objects.far.slot(0).animation = INTRO_FAR_ANIMATION;
    state.objects.far.slot(0).x = FAR_START_X;
    state.objects.far.slot(0).y = FAR_START_Y;
    state.objects.far.slot(1).x = FREE;
    state.objects.far.slot(1).y = FREE;
    setUpTitleAudio(m);
    setUpIntroWindow(m);
    m.sound(APU_COMMAND_SOUND_VOICES, VOICE_0);
    loadSampleSet(mem, port, INTRO_SOUND_SET);
    startSong(mem, port, INTRO_SONG);
    m.sound(APU_COMMAND_SOUND_VOLUME, INTRO_SOUND);
    m.sound(APU_COMMAND_SOUND_VOICES, VOICES_6_7);
    enableNmiAndJoypad(wram, port);
  };
  yield* fadeIn(m.video, wait);
  yield () => {
    for (const [record, name] of [
      [state.objects, 'frame'],
      [state.title, 'speedTarget'],
      [state.title, 'speed'],
    ])
      record[name] = 0;
  };
  for (let left = INTRO_FRAMES; ;) {
    yield* wait();
    yield* input();
    yield () => stepIntroFrame(m);
    if (state.objects.held !== 0) break;
    left--;
    if (left === 0) break;
  }
  yield* fadeOut(m.video, wait);
  yield () => {
    disableNmi(m.wram, m.port);
  };
  yield* ending();
  yield () => setUpGameAudio(m);
}

// Frame jobs return directly; the compatibility entry above owns the original RTL.
export function updateIntroFrame(h) {
  drawIntroObjects(sceneRuntime(h));
}
