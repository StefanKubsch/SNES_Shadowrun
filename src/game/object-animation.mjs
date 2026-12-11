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
import { queueTileUploads, TILE_UPLOAD_JOB_BYTES } from '../platform/object-tile-uploads.mjs';
import {
  pictureBankOf,
  pictureRecordByte,
  pictureRecordWord,
  objectPicture,
  pictureReference,
  pictureWord,
} from '../content/pictures.mjs';
import { firstAnimationFrame, animationPicture } from '../content/animations.mjs';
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

function holdPicture(mem, slot, state) {
  const start = pictureReference(mem, 'starts', state.pointer.offset ^ state.pictureBit);
  setLowObjectWord(mem.wram, 'pictureChange', slot, start);
}

// Advance animation and queue its changed picture in source order.
export function stepAnimationInPlace(h, slot) {
  const { mem } = h.a,
    { wram } = mem,
    state = animationState(wram);
  // The next picture: a change waiting, or the next frame of the stream.
  let picture = null;
  const change = lowObjectWord(wram, 'pictureChange', slot);
  if (change) {
    setLowObjectWord(wram, 'pictureChange', slot, 0);
    if (change !== RESTART) picture = pictureWord(mem, 'starts', change);
  }
  if (picture === null) {
    // The clock: a carry into bit 7 (or out of the word) advances the frame.
    const total =
        longObjectWord(mem, 'animationSpeed', slot) + longObjectWord(mem, 'animationClock', slot),
      sum = total & WORD_MASK,
      clock = sum & CLOCK_MASK;
    state.clockSum = sum;
    setLongObjectWord(mem, 'animationClock', slot, clock);
    if (total <= WORD_MASK && clock === sum) return;
    const directions = lowObjectWord(wram, 'actionDirections', slot);
    if (!directions) return;
    const repeats = (longObjectWord(mem, 'frameRepeats', slot) - 1) & WORD_MASK;
    setLongObjectWord(mem, 'frameRepeats', slot, repeats);
    let frame;
    if (repeats) {
      frame = lowObjectWord(wram, 'frameOffset', slot);
    } else {
      const count = lowObjectWord(wram, 'frameCount', slot);
      if (!count) {
        // The animation has ended.
        setLongObjectWord(mem, 'animationSpeed', slot, 0);
        setLowObjectWord(wram, 'selection', slot, lowObjectWord(wram, 'selection', slot) | ENDED);
        const task = lowObjectWord(wram, 'task', slot);
        if (!(task & WORD_SIGN)) sendEvents(tasksOf(h.a), task, END_EVENT);
        return;
      }
      let frames = count;
      if (count >= PLAYS_ONCE) {
        frames = count & COUNT_MASK;
        setLowObjectWord(wram, 'frameCount', slot, 0);
      }
      setLongObjectWord(mem, 'frameRepeats', slot, frames);
      frame = firstAnimationFrame(mem, directions, lowObjectWord(wram, 'direction', slot));
    }
    setLowObjectWord(wram, 'frameOffset', slot, frame + FRAME_STEP);
    picture = animationPicture(mem, directions, frame);
  }

  // The picture: its bank, its tiles and their slots.
  const bit = (picture & HIGH_PICTURE) ^ HIGH_PICTURE;
  state.pictureBit = bit;
  const bank = pictureBankOf(picture);
  state.pointer.bankWord = bank;
  state.picture.bankWord = bank;
  const start = picture | HIGH_PICTURE;
  state.pointer.offset = start;
  state.picture.offset = start;
  const record = objectPicture(mem, state.pointer.address),
    tiles = record ? record.tiles.length : pictureRecordByte(mem, state.pointer.address, 0);
  state.tileCount = tiles;
  // A list that would fill past 50 (without a carry out of the word) waits.
  const jobs = (tiles << TILE_JOB_SHIFT) + state.uploadIndex;
  if (jobs <= WORD_MASK && jobs >= UPLOAD_LIMIT) return holdPicture(mem, slot, state);
  const owned = lowObjectWord(wram, 'tileSlotCount', slot),
    difference = (tiles - owned) & WORD_MASK;
  if (difference) {
    if (tiles >= owned) {
      // More slots: from the head of the free list, if enough are free.
      if (difference >= state.freeCount) return holdPicture(mem, slot, state);
      state.freeCount = state.freeCount - difference;
      for (let n = difference; n; n--) {
        const taken = state.freeHead;
        state.freeHead = state.readNext(taken);
        state.writeNext(taken, lowObjectWord(wram, 'tileSlotHead', slot));
        setLowObjectWord(wram, 'tileSlotHead', slot, taken);
      }
    } else {
      // Fewer slots: the surplus goes back to the free list.
      const surplus = (difference ^ WORD_MASK) + 1;
      state.freeCount = surplus + state.freeCount;
      for (let n = surplus; n; n--) {
        const freed = lowObjectWord(wram, 'tileSlotHead', slot);
        setLowObjectWord(wram, 'tileSlotHead', slot, state.readNext(freed));
        const free = state.freeHead;
        state.freeHead = freed;
        state.writeNext(freed, free);
      }
    }
    state.slotChange = 0;
    setLowObjectWord(wram, 'tileSlotCount', slot, tiles);
  }

  // Queue two upload jobs per tile.
  state.pointer.offset = start + 1;
  let job = state.uploadIndex,
    tileSlot = lowObjectWord(wram, 'tileSlotHead', slot);
  // A picture without tiles counts down from 0 through FFFF, as the original's DEC.
  for (let n = 0, count = tiles || WORD_MASK + 1; n < count; n++) {
    tileSlot = queueTileUploads(mem, state, state.pointer, job, tileSlot, record?.tiles[n]);
    job = (job + TILE_UPLOAD_JOB_BYTES) & WORD_MASK;
  }
  state.tileCount = 0;
  state.uploadIndex = job;

  // The picture shown, its shadow rule and depth bias.
  const layout = pictureReference(mem, 'layouts', state.pointer.offset ^ state.pictureBit);
  setLongObjectWord(mem, 'picture', slot, layout);
  const rule =
    (record ? record.cells[0] : pictureRecordWord(mem, state.pointer.address, FIRST_CELL)) &
    SHADOW_MASK;
  setLowObjectWord(wram, 'depthRule', slot, rule);
  if (rule) {
    setLowObjectWord(wram, 'depthRule', slot, rule | SHADOW_RULE);
    const before = (state.picture.offset - 1) & WORD_MASK;
    state.picture.offset = before;
    const bias = record
        ? record.shadow & BYTE_MASK
        : pictureRecordWord(mem, state.picture.address, 0),
      extended = bias & BYTE_SIGN ? bias | HIGH_BYTE_MASK : bias & BYTE_MASK;
    setLowObjectWord(wram, 'depthBias', slot, (extended << BIAS_SHIFT) & WORD_MASK);
  }
}
