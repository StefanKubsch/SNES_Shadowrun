// Step an object's animation, allocate/release tile slots and queue its picture.
// Encoded frame/picture data and upload addresses remain presentation bridges.
import { animationState } from '../state/animation.mjs';
import {
  lowObjectWord,
  setLowObjectWord,
  longObjectWord,
  setLongObjectWord,
} from '../state/objects.mjs';
import { sendEvents, tasksOf } from '../script/task-api.mjs';
import { queueTileUploads } from '../platform/object-tile-uploads.mjs';
import {
  pictureBankOf,
  pictureRecordByte,
  pictureRecordWord,
  objectPicture,
} from '../content/pictures.mjs';
import { FRAME_BANK, frameWord } from '../content/animations.mjs';
import { BYTE_MASK, BYTE_SIGN, HIGH_BYTE_MASK, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';

const RESTART = WORD_MASK,
  CLOCK_MASK = 0x7f,
  // The frame count: bit 7 plays the stream once.
  PLAYS_ONCE = 0x80,
  COUNT_MASK = 0x7f,
  // The direction tables and frame streams lie in bank 8C (pictures: src/content/pictures.mjs).
  HIGH_PICTURE = WORD_SIGN,
  // The selection's bit and the task event when an animation ends.
  ENDED = WORD_SIGN,
  END_EVENT = 8,
  // A frame stream entry is a word.
  FRAME_STEP = 2,
  // The upload list holds jobs up to index 50; four bytes of jobs per tile.
  UPLOAD_LIMIT = 0x50,
  TILE_JOB_SHIFT = 2,
  // The picture layout's first cell and its shadow bits; the depth rule's shadow bit.
  FIRST_CELL = 3,
  SHADOW_MASK = 7,
  SHADOW_RULE = WORD_SIGN,
  BIAS_SHIFT = 2;

// The animation step 80:AC2F of the object in slot, without the JSR frame (its return
// word lies only in free stack bytes).
export function stepAnimationInPlace(h, slot) {
  const { mem } = h.a,
    { wram } = mem,
    state = animationState(wram);
  const getObject = (name) => lowObjectWord(wram, name, slot),
    putObject = (name, value) => setLowObjectWord(wram, name, slot, value),
    getFar = (name) => longObjectWord(mem, name, slot),
    putFar = (name, value) => setLongObjectWord(mem, name, slot, value);

  // The original's PHY/PLY pair keeps the caller's Y, which lifted callers do not hold
  // (user decision 2026-11-17): only free stack bytes differ. Every exit returns here.
  const done = () => undefined;

  // The next picture: a change waiting, or the next frame of the stream.
  let picture = null;
  const change = getObject('pictureChange');
  if (change) {
    putObject('pictureChange', 0);
    if (change !== RESTART) picture = change;
  }
  if (picture === null) {
    // The clock: a carry into bit 7 (or out of the word) advances the frame.
    const total = getFar('animationSpeed') + getFar('animationClock'),
      sum = total & WORD_MASK,
      clock = sum & CLOCK_MASK;
    state.clockSum = sum;
    putFar('animationClock', clock);
    if (total <= WORD_MASK && clock === sum) return done();
    const directions = getObject('actionDirections');
    if (!directions) return done();
    state.stream.offset = directions;
    const stream = (offset) => frameWord(mem, state.stream.address, offset);
    const repeats = (getFar('frameRepeats') - 1) & WORD_MASK;
    putFar('frameRepeats', repeats);
    let frame;
    if (repeats) {
      frame = getObject('frameOffset');
    } else {
      const count = getObject('frameCount');
      if (!count) {
        // The animation has ended.
        putFar('animationSpeed', 0);
        putObject('selection', getObject('selection') | ENDED);
        const task = getObject('task');
        if (!(task & WORD_SIGN)) sendEvents(tasksOf(h.a), task, END_EVENT);
        return done();
      }
      let frames = count;
      if (count >= PLAYS_ONCE) {
        frames = count & COUNT_MASK;
        putObject('frameCount', 0);
      }
      putFar('frameRepeats', frames);
      state.pointer.offset = directions;
      state.pointer.bankWord = FRAME_BANK;
      frame = frameWord(mem, state.pointer.address, getObject('direction')) & BYTE_MASK;
    }
    putObject('frameOffset', frame + FRAME_STEP);
    picture = stream(frame);
  }

  // The picture: its bank, its tiles and their slots.
  state.pointer.offset = picture;
  const bit = (picture & HIGH_PICTURE) ^ HIGH_PICTURE;
  state.pictureBit = bit;
  const bank = pictureBankOf(picture);
  state.pointer.bankWord = bank;
  state.picture.bankWord = bank;
  const start = picture | HIGH_PICTURE;
  state.pointer.offset = start;
  state.picture.offset = start;
  const record = objectPicture(mem, state.pointer.address),
    tiles = record ? record.tiles.length : pictureRecordByte(mem, state.pointer.address, 0),
    held = () => {
      putObject('pictureChange', state.pointer.offset ^ state.pictureBit);
      return done();
    };
  state.tileCount = tiles;
  // A list that would fill past 50 (without a carry out of the word) waits.
  const jobs = (tiles << TILE_JOB_SHIFT) + state.uploadIndex;
  if (jobs <= WORD_MASK && jobs >= UPLOAD_LIMIT) return held();
  const owned = getObject('vramSlotCount'),
    difference = (tiles - owned) & WORD_MASK;
  if (difference) {
    if (tiles >= owned) {
      // More slots: from the head of the free list, if enough are free.
      if (difference >= state.freeCount) return held();
      state.freeCount = state.freeCount - difference;
      for (let n = difference; n; n--) {
        const taken = state.freeHead;
        state.freeHead = state.readNext(taken);
        state.writeNext(taken, getObject('vramSlotHead'));
        putObject('vramSlotHead', taken);
      }
    } else {
      // Fewer slots: the surplus goes back to the free list.
      const surplus = (difference ^ WORD_MASK) + 1;
      state.freeCount = surplus + state.freeCount;
      for (let n = surplus; n; n--) {
        const freed = getObject('vramSlotHead');
        putObject('vramSlotHead', state.readNext(freed));
        const free = state.freeHead;
        state.freeHead = freed;
        state.writeNext(freed, free);
      }
    }
    state.slotChange = 0;
    putObject('vramSlotCount', tiles);
  }

  // Queue two upload jobs per tile.
  state.pointer.offset = start + 1;
  let job = state.uploadIndex,
    tileSlot = getObject('vramSlotHead');
  // A picture without tiles counts down from 0 through FFFF, as the original's DEC.
  for (let n = 0, count = tiles || WORD_MASK + 1; n < count; n++)
    ({ job, tileSlot } = queueTileUploads(
      mem,
      state,
      state.pointer,
      job,
      tileSlot,
      record?.tiles[n],
    ));
  state.tileCount = 0;
  state.uploadIndex = job;

  // The picture shown, its shadow rule and depth bias.
  putFar('picture', state.pointer.offset ^ state.pictureBit);
  const rule =
    (record ? record.cells[0] : pictureRecordWord(mem, state.pointer.address, FIRST_CELL)) &
    SHADOW_MASK;
  putObject('depthRule', rule);
  if (rule) {
    putObject('depthRule', rule | SHADOW_RULE);
    const before = (state.picture.offset - 1) & WORD_MASK;
    state.picture.offset = before;
    const bias = record
        ? record.shadow & BYTE_MASK
        : pictureRecordWord(mem, state.picture.address, 0),
      extended = bias & BYTE_SIGN ? bias | HIGH_BYTE_MASK : bias & BYTE_MASK;
    putObject('depthBias', (extended << BIAS_SHIFT) & WORD_MASK);
  }
  return done();
}
