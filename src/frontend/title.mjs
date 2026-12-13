import { narrowIntroWindow } from '../platform/scene-window.mjs';
import { clearPrologueMap } from '../platform/frontend-map-buffers.mjs';
import { tableAt } from '../content/table-value.mjs';
// Title and prologue playback with their frame callbacks.
// The prologue scrolls its text up over 980 frames while the title song fades in.
// The title then shows the intro screen (src/intro), waits, pans the skyline right
// until position 0401 with objects moving over it, scrolls the city down, narrows
// the window and blends three views of the picture in and out, then fades out. A
// held button ends either at once; the title then returns 1 instead of 0.
import { sceneFrames } from '../system/scene-frames.mjs';
import { waitStatus } from '../system/wait-status.mjs';
import { lagFree } from '../vm/frame-events.mjs';
import {
  beginPackedTextEdit,
  endPackedTextEdit,
  PROLOGUE_EDIT,
} from '../data/packed-text-edits.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { sceneRuntime } from '../system/scene-runtime.mjs';
import { startSceneScreen, enableNmiAndJoypad, disableNmi } from '../system/nmi.mjs';
import { runSceneList } from '../system/scene-list.mjs';
import { unpackStream } from '../system/unpack.mjs';
import { readJoypad } from '../system/joypad.mjs';
import { startSong } from '../apu/music-mode.mjs';
import { setSceneScreen } from '../video/scene-screen.mjs';
import { fadeIn, fadeOut, isPalPicture } from '../platform/display.mjs';
import { setTitleScrollColour, stopTitlePrograms } from '../platform/title-video.mjs';
import { setUpIntroScene, setUpIntroWindow, setUpTitleAudio } from '../intro/intro-scene.mjs';
import { clearIntroObjects, drawPanObjects } from '../intro/intro-objects.mjs';
import { titleState } from '../state/title.mjs';
import { titleBuffer, TITLE_RESOURCES } from '../platform/title-buffers.mjs';
import {
  endTitleBlend,
  scrollTitleAcross,
  scrollTitleDown,
  sendPrologueMap,
  sendTitleColours,
  sendTitleUpload,
  sendTitleSprites,
  setTitlePictureView,
  showTitleFrontLayer,
  showTitlePicture,
  startTitleBlend,
} from '../platform/title-video.mjs';
import { APUIO2 } from '../constants/hardware-registers.mjs';
import { TILE_FLIP_BITS } from '../constants/ppu.mjs';
import {
  APU_COMMAND_VOLUME,
  APU_COMMAND_VOLUME_TARGET,
  APU_FULL_VOLUME,
} from '../constants/sound-commands.mjs';
import { BYTE_MASK, BYTE_SIGN, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
import { FLAG_MEMORY_8BIT, FLAG_NEGATIVE, FLAG_ZERO } from '../constants/cpu-flags.mjs';
import {
  MENU_FONT_STREAM,
  PROLOGUE_FONT_STREAM,
  PROLOGUE_SCENE_LIST,
  PROLOGUE_TEXT_STREAM,
  TITLE_PAN_LIST,
  TITLE_SCROLL_LIST,
} from '../content/frontend.mjs';

// The prologue: font and text (src/content/frontend.mjs) into bank 7E, its scene list, 980
// frames; after 120 frames the title song starts at volume 0 and fades in. The text
// scrolls one line every three frames; every eight lines a new text line is centred
// in the tile row below the screen, and after the last one the scroll waits.
const PROLOGUE_FRAMES = 980,
  PROLOGUE_MUSIC_FRAME = 860,
  PROLOGUE_SCROLL_DELAY = 2,
  PROLOGUE_LINE_MASK = 7,
  PROLOGUE_END_DELAY = 0xfa0,
  PROLOGUE_ROW_MASK = 0xfff8,
  PROLOGUE_ROW_SHIFT = 3,
  PROLOGUE_NEW_ROW = 0x780,
  PROLOGUE_ROW_COLUMNS = 0x20,
  PROLOGUE_ROW_END_MASK = 0x3e,
  PROLOGUE_TILE_MASK = TILE_FLIP_BITS | BYTE_MASK,
  FONT_FIRST_CODE = 0x20,
  SONG_TITLE = 1;
// The title progresses by its position: 52 frames of waiting, the pan to
// TITLE_PAN_END; then the vertical scroll at TITLE_SCROLL_SPEED narrows the window a
// line per frame from TITLE_WINDOW_START to TITLE_WINDOW_END (the middle layer leaves
// the screen at TITLE_FRONT_ONLY); after the three views the title ends past its end
// check once the position reaches its end: the European cartridge's values at 50 Hz,
// the US cartridge's at 60 Hz (docs/VIDEO-STANDARD.md).
const TITLE_PAN_WAIT = 0x34,
  TITLE_PAN_END = 0x401,
  TITLE_SCROLL_SPEED = 0xb0,
  TITLE_WINDOW_START = 0x226,
  TITLE_FRONT_ONLY = 0x3e8,
  TITLE_WINDOW_END = 0xdac,
  TITLE_END_CHECK_50HZ = 0x4d10,
  TITLE_END_50HZ = 0x6000,
  TITLE_END_CHECK_60HZ = 0x6510,
  TITLE_END_60HZ = 0x7800,
  // A PAL console ends the title 0200 positions earlier.
  PAL_POSITION_OFFSET = 0x200,
  END_CHECK_SITE = 0x81d7da,
  // Scrolls by a quarter or an eighth of the position.
  QUARTER_SHIFT = 2,
  EIGHTH_SHIFT = 3,
  // The scroll colours 16 to 63.
  SCROLL_FIRST_COLOUR = 16,
  SCROLL_LAST_COLOUR = 63;
// Loading passes with the NMI disabled, measured on the European cartridge at 50 Hz
// (docs/VIDEO-STANDARD.md, "Pauses"): the prologue's setup and the intro screen's.
const PROLOGUE_SETUP_MASTER_CLOCKS = 7964934,
  INTRO_SETUP_MASTER_CLOCKS = 15228846;
// The music beat polls (LDA 2142 / BNE) of the title, by the site of their LDA.
const BEAT_BEFORE_FADE_IN = 0x81d6ba,
  BEAT_BEFORE_PICTURE = 0x81d782,
  BEAT_VIEW_2 = 0x81d79e,
  BEAT_VIEW_3 = 0x81d7b7,
  BEAT_AT_END = 0x81d7f7,
  BEAT_BRANCH_OFFSET = 3;
// The picture (src/platform/title-video.mjs) shows its middle layer at the first of
// three views (lines); its blend fades up over six steps, holds 60 frames and fades
// down over 24.
const PICTURE_VIEWS = [0x9c, 0xbe, 0xdf],
  BLEND_FADE_FIRST = 0x12,
  BLEND_FADE_END = 0x18,
  BLEND_HOLD_FRAMES = 60,
  FADE_STEPS_PER_ENTRY_SHIFT = 2;
// The NMI callbacks: the prologue map; the pan speeds up by
// PAN_ACCELERATION (saturating, 16.16 position with the fraction in
// 'speedTarget') and scrolls the front layer by the position, the middle one by a quarter and the back one by
// an eighth; the vertical scroll moves its speed by one toward the target, scrolls
// the front layer by a quarter of the position and the middle one by an eighth until MIDDLE_SCROLL_END, from
// then on it shows the title's scroll colours. Both show a map at the positions of their
// upload tables (three words: position, source in bank 7E, VRAM word).
const PAN_ACCELERATION = 0x7d0,
  UPLOAD_ENTRY_WORDS = 3,
  MIDDLE_SCROLL_END = 0x78;

// The title tables of bank 81 by name (src/data/tables.mjs).

// Write the next prologue text line, centred, into the tile row below the screen
// after the last line set the end delay and clear the row.
export function drawPrologueLine(mem) {
  const state = titleState(mem.wram);
  const text = (at) => titleBuffer(mem, 'prologueText').byte(at);
  let x =
    ((((state.prologueScroll & PROLOGUE_ROW_MASK) << PROLOGUE_ROW_SHIFT) & WORD_MASK) +
      PROLOGUE_NEW_ROW) &
    (TITLE_RESOURCES.prologueMapBytes - 1);
  const put = (value) => {
    titleBuffer(mem, 'prologueMap').setWord(x, value);
    x = (x + 2) & WORD_MASK;
  };
  const read = state.prologueRead;
  if (text(read) === 0) state.prologueDelay = PROLOGUE_END_DELAY;
  else {
    let padding = PROLOGUE_ROW_COLUMNS,
      at = read;
    for (; text(at) !== 0; at = (at + 1) & WORD_MASK) padding = (padding - 1) & WORD_MASK;
    for (padding >>>= 1; ; put(0)) {
      padding = (padding - 1) & WORD_MASK;
      if (padding & WORD_SIGN) break;
    }
    for (at = read; text(at) !== 0; at = (at + 1) & WORD_MASK) {
      const glyph = (((text(at) - FONT_FIRST_CODE) & WORD_MASK) << 1) & WORD_MASK;
      put(titleBuffer(mem, 'prologueFont').word(glyph) & PROLOGUE_TILE_MASK);
    }
    state.prologueRead = at + 1;
    if ((x & PROLOGUE_ROW_END_MASK) === 0) return;
  }
  do put(0);
  while ((x & PROLOGUE_ROW_END_MASK) !== 0);
}
// Narrow the title window by a line : the first H-DMA entry loses a line
// until one is left, the second and third take the count of the second plus one.
export function moveTitleWindow(wram) {
  narrowIntroWindow(wram);
}
// One fade step of the blend : the original ANDs the step's mask with zero
// and shifts the result, so colours 16-63 of the title palette become black.
export function fadeTitleBlend(m, step) {
  const t = m.mem.gameContent.frontendTables.title,
    entry = step >>> FADE_STEPS_PER_ENTRY_SHIFT,
    colour = (0 & tableAt(t.fadeMasks, entry)) >>> tableAt(t.fadeShifts, entry);
  for (let n = SCROLL_LAST_COLOUR; n >= SCROLL_FIRST_COLOUR; n--)
    setTitleScrollColour(m.mem, n, colour);
}

// Frame jobs return directly; the compatibility entry above owns the original RTL.
export function updatePrologueFrame(h) {
  const { wram, video, port } = sceneRuntime(h),
    state = titleState(wram);
  sendPrologueMap(video, state.prologueScroll);
  state.held = readJoypad(port);
}
// Frame jobs return directly; the compatibility entry above owns the original RTL.
export function updateTitleObjectsFrame(h) {
  const m = sceneRuntime(h),
    state = titleState(m.wram);
  sendTitleSprites(m.video, m.wram);
  drawPanObjects(m, state.position);
}

// Frame jobs return directly; the compatibility entry above owns the original RTL.
export function updateTitlePanFrame(h) {
  const m = sceneRuntime(h),
    state = titleState(m.wram),
    { video } = m;
  sendTitleSprites(video, m.wram);
  const position = state.position;
  if (position !== TITLE_PAN_END) {
    const speed = Math.min(state.speed + PAN_ACCELERATION, WORD_MASK),
      fraction = state.speedTarget + speed;
    state.speed = speed;
    state.speedTarget = fraction;
    const next = (position + (fraction > WORD_MASK ? 1 : 0)) & WORD_MASK;
    state.position = next;
    scrollTitleAcross(video, position, position >>> QUARTER_SHIFT, position >>> EIGHTH_SHIFT);
    const t = m.mem.gameContent.frontendTables.title;
    for (let n = 0; !(tableAt(t.panUploads, n) & WORD_SIGN); n += UPLOAD_ENTRY_WORDS)
      if (tableAt(t.panUploads, n) === next) {
        sendTitleUpload(video, t.panUploads, n);
        break;
      }
  }
  drawPanObjects(m, state.position);
}

// Frame jobs return directly; the compatibility entry above owns the original RTL.
export function updateTitleScrollFrame(h) {
  const m = sceneRuntime(h),
    state = titleState(m.wram),
    { video } = m;
  sendTitleSprites(video, m.wram);
  let speed = state.speed;
  const target = state.speedTarget;
  if (speed !== target) {
    speed = (speed + (speed > target ? -1 : 1)) & WORD_MASK;
    state.speed = speed;
  }
  const position = (state.position + (speed >>> 2)) & WORD_MASK;
  state.position = position;
  const middle = position >>> EIGHTH_SHIFT;
  if (middle < MIDDLE_SCROLL_END) scrollTitleDown(video, position >>> QUARTER_SHIFT, middle);
  else {
    scrollTitleDown(video, position >>> QUARTER_SHIFT);
    sendTitleColours(video);
  }
  const t = m.mem.gameContent.frontendTables.title,
    upload = state.upload;
  if (upload & 1)
    taskStop('title_table_index_frontier', { table: 'frontend_scroll_copies', upload });
  const n = upload >>> 1;
  if (tableAt(t.scrollUploads, n) < position) {
    state.upload = upload + UPLOAD_ENTRY_WORDS * 2;
    sendTitleUpload(video, t.scrollUploads, n);
  }
  state.held = readJoypad(m.port);
}

// Ordinary scene playback returns whether input ended the title early.
export function* playTitle(h, events) {
  const clock = sceneFrames(h, events, 'title');
  let m, state;
  const wait = () => clock.wait(m),
    input = () => clock.input(m),
    held = () => state.held !== 0;
  // The music beat: LDA 2142 until the sound driver's port 2 reads 0 (at the BNE
  // the lag-free frames deliver an NMI, or audio time with the NMI disabled; a
  // recorded run reads its observed port values).
  const beat = function* (site) {
    for (;;) {
      let value;
      yield () => (value = m.port.read(APUIO2, 1, site));
      if (value === 0) return;
      yield* clock.atBranch(
        site + BEAT_BRANCH_OFFSET,
        waitStatus(
          h,
          events,
          FLAG_NEGATIVE | FLAG_ZERO,
          FLAG_MEMORY_8BIT | (value & BYTE_SIGN ? FLAG_NEGATIVE : 0),
        ),
      );
    }
  };
  // Frames with input until a held button (true) or until done() after a frame.
  const frames = function* (done, each = () => {}) {
    for (;;) {
      yield* wait();
      yield* input();
      yield () => each();
      if (held()) return true;
      if (done()) return false;
    }
  };
  // The blend of a view : true if a held button ended it.
  const blend = function* () {
    yield () => startTitleBlend(m.video);
    for (let step = BLEND_FADE_FIRST; step !== BLEND_FADE_END; step++) {
      yield* wait();
      yield () => fadeTitleBlend(m, step);
      yield* input();
      if (held()) return true;
    }
    let left = BLEND_HOLD_FRAMES;
    if (yield* frames(() => --left === 0)) return true;
    for (let step = BLEND_FADE_END - 1; step >= 0; step--) {
      yield* wait();
      yield () => fadeTitleBlend(m, step);
      yield* input();
      if (held()) return true;
    }
    yield () => endTitleBlend(m.video);
    return false;
  };
  const finish = function* (key) {
    yield () => {
      if (key) m.sound(APU_COMMAND_VOLUME_TARGET, 0);
    };
    yield* fadeOut(m.video, wait);
    yield () => {
      disableNmi(m.wram, m.port);
      stopTitlePrograms(m.video, Boolean(key));
    };
    if (!key) yield* beat(BEAT_AT_END);
    return key;
  };

  yield () => {
    m = sceneRuntime(h);
    state = titleState(m.wram);
    m.sound(APU_COMMAND_VOLUME_TARGET, APU_FULL_VOLUME);
    state.tileSlots = 0;
    clearIntroObjects(m.wram);
  };
  if (yield* prologue()) return yield* finish(true);
  yield () => {
    setUpIntroScene(m);
    setUpIntroWindow(m);
    lagFree(events).elapse(INTRO_SETUP_MASTER_CLOCKS);
  };
  yield* beat(BEAT_BEFORE_FADE_IN);
  yield () => enableNmiAndJoypad(m.wram, m.port);
  yield* fadeIn(m.video, wait);
  yield () => {
    state.speedTarget = 0;
    state.speed = 0;
  };
  let left = TITLE_PAN_WAIT;
  if (yield* frames(() => --left === 0)) return yield* finish(true);
  yield () => runSceneList(m.mem, m.video, m.port, TITLE_PAN_LIST);
  const position = () => state.position;
  if (yield* frames(() => true)) return yield* finish(true);
  while (position() !== TITLE_PAN_END) if (yield* frames(() => true)) return yield* finish(true);
  yield () => {
    const { mem, wram, video, port } = m;
    unpackStream(mem, MENU_FONT_STREAM, TITLE_RESOURCES.menuFont & WORD_MASK);
    disableNmi(wram, port);
    runSceneList(mem, video, port, TITLE_SCROLL_LIST);
    state.speedTarget = TITLE_SCROLL_SPEED;
    for (const name of ['speed', 'position', 'upload']) state[name] = 0;
    for (let n = SCROLL_LAST_COLOUR; n >= SCROLL_FIRST_COLOUR; n--) setTitleScrollColour(mem, n, 0);
  };
  yield* wait();
  yield () => enableNmiAndJoypad(m.wram, m.port);
  // The scroll narrows the window from TITLE_WINDOW_START on; the middle layer leaves
  // the screen at TITLE_FRONT_ONLY.
  for (;;) {
    yield* wait();
    yield () => {
      if (position() >= TITLE_WINDOW_START) moveTitleWindow(m.wram);
    };
    yield* input();
    if (held()) return yield* finish(true);
    if (position() >= TITLE_FRONT_ONLY) break;
  }
  yield () => showTitleFrontLayer(m.video);
  for (;;) {
    yield* wait();
    yield* input();
    yield () => moveTitleWindow(m.wram);
    if (held()) return yield* finish(true);
    if (position() >= TITLE_WINDOW_END) break;
  }
  yield* beat(BEAT_BEFORE_PICTURE);
  yield () => showTitlePicture(m.video, PICTURE_VIEWS[0]);
  if ((yield* blend()) || held()) return yield* finish(true);
  for (const [view, site] of [
    [PICTURE_VIEWS[1], BEAT_VIEW_2],
    [PICTURE_VIEWS[2], BEAT_VIEW_3],
  ]) {
    yield () => setTitlePictureView(m.video, view);
    yield* beat(site);
    if ((yield* blend()) || held()) return yield* finish(true);
  }
  // The end: past the end check once the position (0200 more on a PAL console)
  // reaches the end; a PAL console takes the 50 Hz values, else the 60 Hz values.
  const ended = () => {
    if (position() < TITLE_END_CHECK_50HZ) return false;
    const pal = isPalPicture(m.port, END_CHECK_SITE) ? PAL_POSITION_OFFSET : 0;
    if (!pal && position() < TITLE_END_CHECK_60HZ) return false;
    return ((pal + position()) & WORD_MASK) >= (pal ? TITLE_END_50HZ : TITLE_END_60HZ);
  };
  if (yield* frames(ended)) return yield* finish(true);
  return yield* finish(false);

  // 81:DDDB: the prologue; true if a held button ended it.
  function* prologue() {
    yield () => {
      const { mem, wram, video, port } = m;
      const snapshot = beginPackedTextEdit(h.a.mem, PROLOGUE_EDIT);
      try {
        startSceneScreen(wram, video, port);
        setSceneScreen(video);
        unpackStream(mem, PROLOGUE_FONT_STREAM, TITLE_RESOURCES.prologueFont & WORD_MASK);
        unpackStream(mem, PROLOGUE_TEXT_STREAM, TITLE_RESOURCES.prologueText);
        runSceneList(mem, video, port, PROLOGUE_SCENE_LIST);
      } finally {
        endPackedTextEdit(h.a.mem, snapshot);
      }
      setUpTitleAudio(m);
      for (const name of ['prologueScroll', 'prologueDelay', 'prologueRead']) state[name] = 0;
      lagFree(events).elapse(PROLOGUE_SETUP_MASTER_CLOCKS);
      enableNmiAndJoypad(wram, port);
      clearPrologueMap(m.wram);
    };
    yield* fadeIn(m.video, wait);
    for (let frame = PROLOGUE_FRAMES; ;) {
      yield* wait();
      yield* input();
      yield () => {
        const delay = (state.prologueDelay - 1) & WORD_MASK;
        state.prologueDelay = delay;
        if (!(delay & WORD_SIGN)) return;
        state.prologueDelay = PROLOGUE_SCROLL_DELAY;
        const scroll = (state.prologueScroll + 1) & WORD_MASK;
        state.prologueScroll = scroll;
        if ((scroll & PROLOGUE_LINE_MASK) === 0) drawPrologueLine(m.mem);
      };
      if (held()) return true;
      if (frame === PROLOGUE_MUSIC_FRAME)
        yield () => {
          m.sound(APU_COMMAND_VOLUME, 0);
          m.sound(APU_COMMAND_VOLUME_TARGET, APU_FULL_VOLUME);
          startSong(m.mem, m.port, SONG_TITLE);
        };
      if (--frame === 0) {
        yield* fadeOut(m.video, wait);
        return false;
      }
    }
  }
}
