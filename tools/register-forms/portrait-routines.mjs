// The portrait unpack 80:9F6D and the portrait DMA job 80:8FF5 as register forms for
// register-level callers (moved from src/platform/portrait-tiles.mjs, whose lifted forms
// take their inputs as parameters and leave no registers).
import { unpackLong, UNPACK_7F } from '../../src/system/unpack.mjs';
import { uploadPortraitTilesJsr } from './jsr-forms.mjs';
import { PORTRAIT_UPLOAD_REQUEST } from '../../src/data/wram.mjs';
import { BYTE_BITS } from '../../src/constants/bits.mjs';
import { FLAG_NEGATIVE, FLAG_ZERO } from '../../src/constants/cpu-flags.mjs';

// The stream in A and Y, the offset in X; A, X and Y as the original's copy leaves them.
export function unpackPortraitRoutine(h) {
  const { ctx } = h;
  const unpacked = unpackLong(h.a.mem, ctx.a, ctx.y, ctx.x, UNPACK_7F);
  Object.assign(ctx, { a: unpacked.length, x: unpacked.sourceEnd, y: unpacked.outputEnd });
  return h.rts();
}
// The VRAM address in X; A the finished request word, its sign set.
export function* uploadPortraitTilesSequence(h, events) {
  const { ctx } = h,
    result = yield* uploadPortraitTilesJsr(h, events, ctx.x),
    { wram } = h.a.mem;
  ctx.a = wram[PORTRAIT_UPLOAD_REQUEST] | (wram[PORTRAIT_UPLOAD_REQUEST + 1] << BYTE_BITS);
  ctx.status = (ctx.status | FLAG_NEGATIVE) & ~FLAG_ZERO;
  return result;
}
