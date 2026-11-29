// Title and prologue playback with their frame callbacks.
// The prologue scrolls its text up over 980 frames while the title song fades in.
// The title then shows the intro screen (src/intro), waits, pans the skyline right
// until position 0401 with objects moving over it, scrolls the city down, narrows
// the window and blends three views of the picture in and out, then fades out. A
// held button ends either at once; the title then returns 1 instead of 0.
import { sceneFrames } from '../system/scene-frames.mjs';
import { waitStatus } from '../system/wait-status.mjs';
import {
  beginPackedTextEdit,
  endPackedTextEdit,
  PROLOGUE_EDIT,
} from '../data/packed-text-edits.mjs';
import { decodeOnce, tableEntries } from '../data/named-tables.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { sceneRuntime } from '../system/scene-runtime.mjs';
import { startSceneScreen, enableNmiAndJoypad, disableNmi } from '../system/nmi.mjs';
import { runSceneList } from '../system/scene-list.mjs';
import { unpackStream } from '../system/unpack.mjs';
import { readJoypad } from '../system/joypad.mjs';
import { startSong } from '../apu/music-mode.mjs';
import { setSceneScreen } from '../video/scene-screen.mjs';
import { fadeIn, fadeOut } from '../video/fades.mjs';
import { setUpIntroScene, setUpIntroWindow, setUpTitleAudio } from '../intro/intro-scene.mjs';
import { clearIntroObjects, drawPanObjects } from '../intro/intro-objects.mjs';
import { titleState, TITLE_RESOURCES } from '../state/title.mjs';
import { APUIO2, STAT77, STAT78_PAL } from '../constants/hardware-registers.mjs';
import {
  BG_1,
  BG_2,
  BG_3,
  CGADSUB_HALF,
  CGSWSEL_SUB_SCREEN,
  LAYER_BG1,
  LAYER_BG2,
  OAM_BYTES,
  TILE_FLIP_BITS,
} from '../constants/ppu.mjs';
import {
  APU_COMMAND_VOLUME,
  APU_COMMAND_VOLUME_TARGET,
  APU_FULL_VOLUME,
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

const LONG_MASK = 0xffffff,
  // Sources in bank 7E given by their address word.
  WRAM_SOURCE = (TITLE_RESOURCES.sourceBase >>> WORD_BITS) << WORD_BITS;
// The prologue: font and text (packed in bank 81) into bank 7E, its scene list, 980
// frames; after 120 frames the title song starts at volume 0 and fades in. The text
// scrolls one line every three frames; every eight lines a new text line is centred
// in the tile row below the screen, and after the last one the scroll waits.
const PROLOGUE_FONT_PACKED = 0x81f803,
  PROLOGUE_TEXT_PACKED = 0x81f5ce,
  PROLOGUE_LIST = 0x81f768,
  PROLOGUE_FRAMES = 980,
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
  SONG_TITLE = 1,
  // The prologue text is read in data bank 7E.
  PROLOGUE_TEXT_LONG = TITLE_RESOURCES.sourceBase + TITLE_RESOURCES.prologueText;
// The title progresses by its position: 52 frames of waiting, the pan to
// TITLE_PAN_END; then the vertical scroll at TITLE_SCROLL_SPEED narrows the window a
// line per frame from TITLE_WINDOW_START to TITLE_WINDOW_END (BG2 leaves the main
// screen at TITLE_BG1_ONLY); after the three views the title ends past
// TITLE_END_CHECK once the position reaches TITLE_END.
const TITLE_PAN_WAIT = 0x34,
  TITLE_PAN_END = 0x401,
  TITLE_SCROLL_SPEED = 0xb0,
  TITLE_WINDOW_START = 0x226,
  TITLE_BG1_ONLY = 0x3e8,
  TITLE_WINDOW_END = 0xdac,
  TITLE_END_CHECK = 0x4d10,
  TITLE_END = 0x6000,
  // A PAL console (STAT78 bit 4, read as the high byte of the STAT77 word) ends the
  // title 0200 positions earlier.
  STAT77_WORD_PAL = STAT78_PAL << BYTE_BITS,
  PAL_POSITION_SHIFT = 3,
  END_CHECK_SITE = 0x81d7da,
  // Scrolls by a quarter or an eighth of the position.
  QUARTER_SHIFT = 2,
  EIGHTH_SHIFT = 3,
  TITLE_PAN_LIST = 0x81f6df,
  TITLE_SCROLL_LIST = 0x81f6e5,
  MENU_FONT_PACKED = 0x84daf2,
  TITLE_SCROLL_COLOURS_BYTES = 0x60;
// The music beat polls (LDA 2142 / BNE) of the title, by the site of their LDA.
const BEAT_BEFORE_FADE_IN = 0x81d6ba,
  BEAT_BEFORE_PICTURE = 0x81d782,
  BEAT_VIEW_2 = 0x81d79e,
  BEAT_VIEW_3 = 0x81d7b7,
  BEAT_AT_END = 0x81d7f7,
  BEAT_BRANCH_OFFSET = 3;
// The picture : BG1 and BG2 with character bases 3 and 1, BG2 at the first
// of three views; the blend  adds BG1 at half to BG2 on the sub screen,
// fading up over six steps, holding 60 frames, and fading down over 24.
const PICTURE_LAYERS = LAYER_BG1 | LAYER_BG2,
  PICTURE_CHARACTERS = 0x13,
  BG2_VIEWS = [0x9c, 0xbe, 0xdf],
  BLEND_MATH = CGADSUB_HALF | LAYER_BG1,
  BLEND_FADE_FIRST = 0x12,
  BLEND_FADE_END = 0x18,
  BLEND_HOLD_FRAMES = 60,
  FADE_STEPS_PER_ENTRY_SHIFT = 2;
// The NMI callbacks: the prologue tilemap to VRAM word 1000; the pan speeds up by
// PAN_ACCELERATION (saturating, 16.16 position with the fraction in
// 'speedTarget') and scrolls BG1 by the position, BG2 by a quarter and BG3 by
// an eighth; the vertical scroll moves its speed by one toward the target, scrolls
// BG1 by a quarter of the position and BG2 by an eighth until BG2_SCROLL_END, from
// then on it sends the title colours to CGRAM colour 16. Both send an 800 byte map
// to VRAM at the positions of their upload tables (three words: position, source in
// bank 7E, VRAM word).
const PROLOGUE_TILEMAP_VRAM = 0x1000,
  PAN_ACCELERATION = 0x7d0,
  UPLOAD_ENTRY_WORDS = 3,
  UPLOAD_BYTES = 0x800,
  BG2_SCROLL_END = 0x78,
  SCROLL_FIRST_COLOUR = 0x10;

const readLongWord = (mem, at) =>
  mem.read8(at & LONG_MASK) | (mem.read8((at + 1) & LONG_MASK) << BYTE_BITS);
const writeLongWord = (mem, at, value) => {
  mem.write8(at & LONG_MASK, value & BYTE_MASK);
  mem.write8((at + 1) & LONG_MASK, (value >>> BYTE_BITS) & BYTE_MASK);
};

// The title tables of bank 81 by name (src/data/tables.mjs).
const titleTables = (mem) =>
  decodeOnce(mem, 'title', (image) => {
    const tables = {};
    for (const [key, name] of [
      ['panUploads', 'frontend_vram_copies'],
      ['scrollUploads', 'frontend_vram_uploads'],
      ['fadeShifts', 'frontend_menu_fade_shifts'],
      ['fadeMasks', 'frontend_menu_fade_masks'],
    ]) {
      const values = tableEntries(image, name);
      tables[key] = (index) => {
        const value = values[index];
        if (value === undefined) taskStop('title_table_index_frontier', { table: name, index });
        return value;
      };
    }
    return Object.freeze(tables);
  });

// Write the next prologue text line, centred, into the tile row below the screen
// after the last line set the end delay and clear the row.
export function drawPrologueLine(mem) {
  const state = titleState(mem.wram);
  const text = (at) => mem.read8((PROLOGUE_TEXT_LONG + at) & LONG_MASK);
  let x =
    ((((state.prologueScroll & PROLOGUE_ROW_MASK) << PROLOGUE_ROW_SHIFT) & WORD_MASK) +
      PROLOGUE_NEW_ROW) &
    (TITLE_RESOURCES.prologueMapBytes - 1);
  const put = (value) => {
    writeLongWord(mem, TITLE_RESOURCES.prologueMap + x, value);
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
      put(readLongWord(mem, TITLE_RESOURCES.prologueFont + glyph) & PROLOGUE_TILE_MASK);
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
  titleState(wram).narrowWindow();
}
// One fade step of the blend : the original ANDs the step's mask with zero
// and shifts the result, so colours 16-63 of the title palette become black.
export function fadeTitleBlend(m, step) {
  const t = titleTables(m.mem),
    entry = step >>> FADE_STEPS_PER_ENTRY_SHIFT,
    colour = (0 & t.fadeMasks(entry)) >>> t.fadeShifts(entry);
  for (let at = TITLE_SCROLL_COLOURS_BYTES - 2; at >= 0; at -= 2)
    writeLongWord(m.mem, TITLE_RESOURCES.palette + at, colour);
}
// Show the title picture.
function showTitlePicture(video) {
  video.setMainLayers(PICTURE_LAYERS);
  video.setCharacterBases(BG_1, PICTURE_CHARACTERS);
  video.setVerticalScroll(BG_2, BG2_VIEWS[0]);
}

// Frame jobs return directly; the compatibility entry above owns the original RTL.
export function updatePrologueFrame(h) {
  const { wram, video, port } = sceneRuntime(h),
    state = titleState(wram);
  const tilemap = {
    to: 'vram',
    source: TITLE_RESOURCES.prologueMap,
    bytes: TITLE_RESOURCES.prologueMapBytes,
    address: PROLOGUE_TILEMAP_VRAM,
  };
  video.transfer(0, tilemap, ['address', 'modeAndTarget', 'source', 'bytes']);
  video.setVerticalScroll(BG_3, state.prologueScroll);
  video.transfer(0, tilemap, ['increment', 'bank', 'start']);
  state.held = readJoypad(port);
}
// An 800 byte map from source in bank 7E to the VRAM word vram, by DMA on channel 0.
function sendMap(video, source, vram) {
  video.transfer(
    0,
    { to: 'vram', source: WRAM_SOURCE | source, bytes: UPLOAD_BYTES, address: vram },
    ['increment', 'mode', 'target', 'source', 'bank', 'bytes', 'address', 'start'],
  );
}

// Frame jobs return directly; the compatibility entry above owns the original RTL.
export function updateTitleObjectsFrame(h) {
  const m = sceneRuntime(h),
    state = titleState(m.wram);
  m.video.copyToOam(TITLE_RESOURCES.spriteSource, OAM_BYTES);
  drawPanObjects(m, state.position);
}

// Frame jobs return directly; the compatibility entry above owns the original RTL.
export function updateTitlePanFrame(h) {
  const m = sceneRuntime(h),
    state = titleState(m.wram),
    { video } = m;
  video.copyToOam(TITLE_RESOURCES.spriteSource, OAM_BYTES);
  const position = state.position;
  if (position !== TITLE_PAN_END) {
    const speed = Math.min(state.speed + PAN_ACCELERATION, WORD_MASK),
      fraction = state.speedTarget + speed;
    state.speed = speed;
    state.speedTarget = fraction;
    const next = (position + (fraction > WORD_MASK ? 1 : 0)) & WORD_MASK;
    state.position = next;
    video.setHorizontalScroll(BG_1, position);
    video.setHorizontalScroll(BG_2, position >>> QUARTER_SHIFT);
    video.setHorizontalScroll(BG_3, position >>> EIGHTH_SHIFT);
    const t = titleTables(m.mem);
    for (let n = 0; !(t.panUploads(n) & WORD_SIGN); n += UPLOAD_ENTRY_WORDS)
      if (t.panUploads(n) === next) {
        sendMap(video, t.panUploads(n + 1), t.panUploads(n + 2));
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
  video.copyToOam(TITLE_RESOURCES.spriteSource, OAM_BYTES);
  let speed = state.speed;
  const target = state.speedTarget;
  if (speed !== target) {
    speed = (speed + (speed > target ? -1 : 1)) & WORD_MASK;
    state.speed = speed;
  }
  const position = (state.position + (speed >>> 2)) & WORD_MASK;
  state.position = position;
  video.setVerticalScroll(BG_1, position >>> QUARTER_SHIFT);
  if (position >>> EIGHTH_SHIFT < BG2_SCROLL_END)
    video.setVerticalScroll(BG_2, position >>> EIGHTH_SHIFT);
  else {
    video.transfer(
      0,
      {
        to: 'cgram',
        address: SCROLL_FIRST_COLOUR,
        source: TITLE_RESOURCES.palette,
        bytes: TITLE_SCROLL_COLOURS_BYTES,
      },
      ['address', 'mode', 'target', 'source', 'bank', 'bytes', 'start'],
    );
  }
  const t = titleTables(m.mem),
    upload = state.upload;
  if (upload & 1)
    taskStop('title_table_index_frontier', { table: 'frontend_vram_uploads', upload });
  const n = upload >>> 1;
  if (t.scrollUploads(n) < position) {
    state.upload = upload + UPLOAD_ENTRY_WORDS * 2;
    sendMap(video, t.scrollUploads(n + 1), t.scrollUploads(n + 2));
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
    yield () => {
      m.video.setMainLayers(LAYER_BG1);
      m.video.setSubLayers(LAYER_BG2);
      m.video.setColourSelect(CGSWSEL_SUB_SCREEN);
      m.video.setColourMathLayers(BLEND_MATH);
    };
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
    yield () => {
      m.video.setMainLayers(LAYER_BG1);
      m.video.setSubLayers(0);
    };
    return false;
  };
  const finish = function* (key) {
    yield () => {
      if (key) m.sound(APU_COMMAND_VOLUME_TARGET, 0);
    };
    yield* fadeOut(m.video, wait);
    yield () => {
      disableNmi(m.wram, m.port);
      // The held button's exit writes the word 0 to HDMAEN and 420D.
      if (key) m.video.enableHdmaWord(0);
      else m.video.enableHdma(0);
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
    unpackStream(mem, MENU_FONT_PACKED, TITLE_RESOURCES.menuFont & WORD_MASK);
    disableNmi(wram, port);
    runSceneList(mem, video, port, TITLE_SCROLL_LIST);
    state.speedTarget = TITLE_SCROLL_SPEED;
    for (const name of ['speed', 'position', 'upload']) state[name] = 0;
    for (let at = TITLE_SCROLL_COLOURS_BYTES - 2; at >= 0; at -= 2)
      writeLongWord(mem, TITLE_RESOURCES.palette + at, 0);
  };
  yield* wait();
  yield () => enableNmiAndJoypad(m.wram, m.port);
  // The scroll narrows the window from TITLE_WINDOW_START on; BG2 leaves the main
  // screen at TITLE_BG1_ONLY.
  for (;;) {
    yield* wait();
    yield () => {
      if (position() >= TITLE_WINDOW_START) moveTitleWindow(m.wram);
    };
    yield* input();
    if (held()) return yield* finish(true);
    if (position() >= TITLE_BG1_ONLY) break;
  }
  yield () => m.video.setMainLayers(LAYER_BG1);
  for (;;) {
    yield* wait();
    yield* input();
    yield () => moveTitleWindow(m.wram);
    if (held()) return yield* finish(true);
    if (position() >= TITLE_WINDOW_END) break;
  }
  yield* beat(BEAT_BEFORE_PICTURE);
  yield () => showTitlePicture(m.video);
  if ((yield* blend()) || held()) return yield* finish(true);
  for (const [view, site] of [
    [BG2_VIEWS[1], BEAT_VIEW_2],
    [BG2_VIEWS[2], BEAT_VIEW_3],
  ]) {
    yield () => m.video.setVerticalScroll(BG_2, view);
    yield* beat(site);
    if ((yield* blend()) || held()) return yield* finish(true);
  }
  // The end: past TITLE_END_CHECK once the position (0200 more on a PAL console)
  // reaches TITLE_END.
  const ended = () => {
    if (position() < TITLE_END_CHECK) return false;
    const pal = (m.port.read(STAT77, 2, END_CHECK_SITE) & STAT77_WORD_PAL) >>> PAL_POSITION_SHIFT;
    return ((pal + position()) & WORD_MASK) >= TITLE_END;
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
        unpackStream(mem, PROLOGUE_FONT_PACKED, TITLE_RESOURCES.prologueFont & WORD_MASK);
        unpackStream(mem, PROLOGUE_TEXT_PACKED, TITLE_RESOURCES.prologueText);
        runSceneList(mem, video, port, PROLOGUE_LIST);
      } finally {
        endPackedTextEdit(h.a.mem, snapshot);
      }
      setUpTitleAudio(m);
      for (const name of ['prologueScroll', 'prologueDelay', 'prologueRead']) state[name] = 0;
      enableNmiAndJoypad(wram, port);
      state.clearPrologueMap();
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
