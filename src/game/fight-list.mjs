// Maintain the fight list and its first/last-entry lifecycle, karma reward and music.
// Removal rereads the live end after every copy, including the original extra move.
import { NATIVE_TEXT } from '../data/native-texts.mjs';
import { fightState, FIGHT_MUSIC_MODE, TARGET_FLAGS } from '../state/fight.mjs';
import { partyState } from '../state/party.mjs';
import { setTextCursor, printNumber } from './window-text.mjs';
import { printText } from './text-print.mjs';
import { showNotice } from './notice-show.mjs';
import { drawTextBuffer } from './text-draw.mjs';
import { setMusicModeInPlace } from '../apu/audio-routines.mjs';
import { playSoundEffectCall } from '../apu/sound-effect.mjs';
import { setMusicMode } from '../apu/music-mode.mjs';
import { segmentSequence } from '../system/sequence-runner.mjs';
import { BYTE_MASK, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
import { objectWord } from '../state/objects.mjs';

// The fight's karma is an eighth of the karma; FFFF keeps no music.
const FIGHT_KARMA_SHIFT = 3,
  NO_MUSIC = WORD_MASK;

// Append object to the fight list (80:8521; the original has no capacity check).
export function appendToFightList(mem, port, object) {
  const fight = fightState(mem),
    index = (fight.lastIndex + 2) & WORD_MASK;
  fight.lastIndex = index;
  // Through the data bank 80 as the original (src/system/data-bank.mjs).
  fight.writeObject(index, object);
  if (index !== 0) return;
  fight.karmaAtStart = fight.karma >>> FIGHT_KARMA_SHIFT;
  fight.musicBefore = NO_MUSIC;
  if (!fight.musicEnabled) return;
  const music = fight.currentMusic;
  if (music === FIGHT_MUSIC_MODE) return;
  fight.musicBefore = music;
  setMusicMode(mem, port, FIGHT_MUSIC_MODE);
}

// The karma notice: at 10/2, nine columns (ten from a gain of 10 on) and three rows,
// text 4 for 78 frames; then the gain at the cursor, the text 7117 and the sound 32 at
// level FF on voices 7.
const KARMA_NOTICE = { left: 10, top: 2, columns: 9, wideColumns: 10, rows: 3 },
  WIDE_FROM = 10,
  NOTICE_TEXT = 4,
  NOTICE_FRAMES = 0x78,
  KARMA_SOUND = 0x32,
  KARMA_SOUND_LEVEL = BYTE_MASK,
  KARMA_SOUND_VOICES = 7,
  NO_OBJECT = WORD_MASK,
  // The music mode without the restore option.
  MUSIC_OFF = 0;
// Original call sites (JSR, the music JSL) and callees.
const negative = (value) => (value & WORD_SIGN) !== 0;

// Remove the object (the direct page word 00) from the fight list (80:855E), a sequence
// that ends with the native's RTS and composes all reward and audio callees directly.
export function* removeFromFightListSequence(h, events, renderBuffer = drawTextBuffer) {
  const { mem } = h.a,
    fight = fightState(mem);
  let state = 'missing';
  yield () => {
    const object = fight.windows.windowArgument;
    let x = fight.lastIndex;
    while (!negative(x) && fight.readObject(x) !== object) x = (x - 2) & WORD_MASK;
    if (negative(x)) return;
    // Close the gap; the end is read again after each move, as the original.
    do {
      fight.writeObject(x, fight.readObject(x + 2));
      x = (x + 2) & WORD_MASK;
    } while (x < fight.lastIndex);
    if (fight.firstRemoval === 0) {
      fight.firstRemoval = WORD_MASK;
      const members = partyState(mem).lastIndex;
      if (!negative(partyState(mem).leaderOnly) && !negative(members))
        for (let m = members; !negative(m); m = (m - 2) & WORD_MASK) {
          const position = partyState(mem).member(m / 2).position;
          if (position !== 0) partyState(mem).member(m / 2).position = position - 1;
        }
    }
    const last = (fight.lastIndex - 2) & WORD_MASK;
    fight.lastIndex = last;
    if (!negative(last)) {
      state = 'removed';
      return;
    }
    const gain = ((fight.karma >>> FIGHT_KARMA_SHIFT) - fight.karmaAtStart) & WORD_MASK;
    state = gain === 0 ? 'ended' : 'gain';
    if (gain === 0) return;
    fight.karmaAtStart = gain;
    Object.assign(fight.windows.opening, {
      columns: gain >= WIDE_FROM ? KARMA_NOTICE.wideColumns : KARMA_NOTICE.columns,
      left: KARMA_NOTICE.left,
      top: KARMA_NOTICE.top,
      rows: KARMA_NOTICE.rows,
      palette: 0,
    });
    fight.notices.textNumber = NOTICE_TEXT;
    fight.notices.frames = NOTICE_FRAMES;
  };
  if (state === 'gain') {
    const shown = {};
    yield* showNotice(h, events, renderBuffer, shown);
    yield () => {
      fight.windows.windowArgument = shown.window;
      fight.windows.valueArgument = 0;
      fight.windows.cursorRowArgument = 0;
    };
    yield* segmentSequence(() => setTextCursor(h));
    yield () => (fight.windows.valueArgument = fight.karmaAtStart);
    yield* printNumber(h, events, renderBuffer);
    yield () => (fight.windows.valueArgument = NATIVE_TEXT.karma);
    yield* printText(h, events, renderBuffer);
    yield () => {
      fight.windows.windowArgument = NO_OBJECT;
      fight.sound.level = KARMA_SOUND_LEVEL;
      fight.sound.voices = KARMA_SOUND_VOICES;
      fight.sound.effect = KARMA_SOUND;
    };
    yield* segmentSequence(() => playSoundEffectCall(h));
  }
  if (state === 'gain' || state === 'ended') {
    let mode = null;
    yield () => {
      if (!fight.restoreMusic) {
        mode = MUSIC_OFF;
        return;
      }
      const music = fight.musicBefore;
      if (negative(music)) return;
      mode = music;
    };
    if (mode !== null) yield () => setMusicModeInPlace(h, mode);
  }
}

// Script queries walk the list from the last entry down.
const LIST_STEP = 2,
  NONE = WORD_MASK;
const listIndex = (mem) => fightState(mem).lastIndex;
const listObject = (mem, entry) => fightState(mem).readObject(entry);
// The entries from the last index down while not negative.
function* listEntries(mem) {
  for (let entry = listIndex(mem); !(entry & WORD_SIGN); entry = (entry - LIST_STEP) & WORD_MASK)
    yield entry;
}
// The entry of the object in the list, or -1.
function findInList(mem, object) {
  for (const entry of listEntries(mem)) if (listObject(mem, entry) === object) return entry;
  return -1;
}

// 80:8656: TRUE (FFFF) when the object is in the fight list, else 0.
export const isInFightList = (mem, object) => (findInList(mem, object) < 0 ? 0 : WORD_MASK);
// 80:866F: TRUE (FFFF) when an object of the fight list is drawn on screen and may be
// targeted, else 0.
export function hasFightTarget(mem) {
  for (const entry of listEntries(mem)) {
    const flags = objectWord(mem, 'flags', listObject(mem, entry));
    if (flags & TARGET_FLAGS.onScreen && !(flags & TARGET_FLAGS.excluded)) return WORD_MASK;
  }
  return 0;
}
// 80:8631: the object before the object in the fight list. A negative object gives the
// last one, an object not in the list the one before the last; none (an empty list or
// the object first) gives FFFF.
export function previousFightObject(mem, object) {
  const last = listIndex(mem);
  if (last & WORD_SIGN) return NONE;
  if (object & WORD_SIGN) return listObject(mem, last);
  const found = findInList(mem, object),
    entry = ((found < 0 ? last : found) - LIST_STEP) & WORD_MASK;
  return entry & WORD_SIGN ? NONE : listObject(mem, entry);
}
