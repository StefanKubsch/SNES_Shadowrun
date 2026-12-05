// Restore object pictures after dialog portraits have reused their tile slots.
// Queue order, live pointer aliases and waits remain part of the upload contract.
import { animationState } from '../state/animation.mjs';
import { waitStatus } from '../system/wait-status.mjs';
import { lagFree } from '../vm/frame-events.mjs';
import { nmiAtBranch, waitForCounterWord } from '../system/frame-wait.mjs';
import { stepAnimationInPlace } from './object-animation.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
import { FLAG_MEMORY_8BIT, FLAG_NEGATIVE, FLAG_ZERO } from '../constants/cpu-flags.mjs';
import { lowObjectWord } from '../state/objects.mjs';
import { queueTileUploads } from '../platform/object-tile-uploads.mjs';
import { PICTURE_BANK, objectPicture } from '../content/pictures.mjs';
import { FRAME_BANK, frameWord } from '../content/animations.mjs';

const HIGH_PICTURE = WORD_SIGN,
  // The stream's word before the frame offset is the picture shown.
  FRAME_STEP = 2,
  // The upload list holds jobs up to index 50; four bytes of jobs per tile.
  UPLOAD_LIMIT = 0x50,
  TILE_JOB_SHIFT = 2;
// The waits' loads (their branches follow the 3-byte load).
const FULL_WAIT = 0x80ae5e,
  END_WAIT = 0x80ae0c,
  LOAD_BYTES = 3;

// One more job list for the NMI (81:A954).
function countJobList(wram) {
  animationState(wram).jobs = animationState(wram).jobs + 1;
}

// Wait at the load site until the NMI has run all job lists (LDA 7E:1562, BNE back).
function* waitForJobLists(h, events, site) {
  const { wram } = h.a.mem;
  if (!lagFree(events)) taskStop('game_lag_free_required');
  // The wait's branch sees the job count's sign in 16-bit mode.
  for (let value; (value = animationState(wram).jobs) !== 0;) {
    const status = waitStatus(
      h,
      events,
      FLAG_MEMORY_8BIT | FLAG_NEGATIVE | FLAG_ZERO,
      value & WORD_SIGN ? FLAG_NEGATIVE : 0,
    );
    yield* nmiAtBranch(h, events, site + LOAD_BYTES, status);
  }
}

// Request the tiles of the draw list's objects again (80:ADF4), a sequence composing the
// live frame wait, for lifted callers without the JSR frame (the caller's return word
// lies only in free stack bytes); the per-object request (80:AE12) runs without its
// frame as well. The RTS form for register-level call tables is in
// tools/register-forms/upkeep-routines.mjs.
export function* reloadObjectTiles(h, events) {
  const { mem } = h.a,
    { wram } = mem;
  let index, slot;
  yield () => {
    animationState(wram).stream.bankWord = FRAME_BANK;
    index = animationState(wram).drawIndex;
  };
  do {
    yield () => {
      // The draw list through the data bank, as the original's LDX abs,Y.
      slot = animationState(wram).readDrawObject(mem, h.a, index);
    };
    yield* reloadSequence(h, events, slot);
    yield () => {
      index = (index - FRAME_STEP) & WORD_MASK;
    };
  } while (!(index & WORD_SIGN));
  yield () => countJobList(wram);
  yield* waitForJobLists(h, events, END_WAIT);
}

// Request the tiles of the object in slot again (80:AE12), without the JSR frame.
function* reloadSequence(h, events, slot) {
  const { mem } = h.a,
    { wram } = mem;
  const state = animationState(wram);

  // A picture change still waiting: the animation step takes it, a frame apart.
  let change = 0;
  yield () => {
    change = lowObjectWord(wram, 'pictureChange', slot);
  };
  if (change) {
    for (;;) {
      yield () => stepAnimationInPlace(h, slot);
      let waiting = false;
      yield () => {
        waiting = lowObjectWord(wram, 'pictureChange', slot) !== 0;
        if (waiting) countJobList(wram);
      };
      if (!waiting) return;
      yield* waitForCounterWord(h, events);
    }
  }

  // The current picture: the stream's word before the frame offset.
  let tiles = 0,
    record,
    full = false;
  yield () => {
    const directions = lowObjectWord(wram, 'actionDirections', slot);
    state.stream.offset = directions;
    const frame = (lowObjectWord(wram, 'frameOffset', slot) - FRAME_STEP) & WORD_MASK,
      picture = (frameWord(mem, state.stream.address, frame) + 1) & WORD_MASK;
    state.reloadPicture.offset = picture | HIGH_PICTURE;
    state.reloadPicture.bankWord = PICTURE_BANK + (picture & HIGH_PICTURE ? 1 : 0);
    record = objectPicture(mem, state.reloadPicture.address - 1);
    tiles = lowObjectWord(wram, 'vramSlotCount', slot);
    if (!tiles) return;
    state.reloadTiles = tiles;
    const jobs = ((tiles << TILE_JOB_SHIFT) & WORD_MASK) + state.uploadIndex;
    // Past FFFF the original does not compare and does not wait.
    full = jobs <= WORD_MASK && jobs >= UPLOAD_LIMIT;
    if (full) countJobList(wram);
  };
  if (!tiles) return;
  if (full) yield* waitForJobLists(h, events, FULL_WAIT);

  // Two upload jobs per tile into the object's slots.
  yield () => {
    let job = state.uploadIndex,
      tileSlot = lowObjectWord(wram, 'vramSlotHead', slot);
    for (let n = 0; n < tiles; n++)
      ({ job, tileSlot } = queueTileUploads(
        mem,
        state,
        state.reloadPicture,
        job,
        tileSlot,
        record?.tiles[n],
      ));
    state.reloadTiles = 0;
    state.uploadIndex = job;
  };
}
