// The text uploads the window code requests from the game NMI, which sends them in
// 81:A9E1 (clearTextTiles in src/platform/frame-uploads.mjs): the window map, the clear
// of a window's text tiles, the text buffer and its read back. A request counts up and
// the caller waits until the NMI takes it, as the original's loops at 81:ACAF, ACBD, ACC3
// and ACC9. Their back branches stay the device's wait observations
// (src/vm/frame-events.mjs) and instant text's (src/game/instant-text.mjs).
import { frameRequests } from '../platform/frame-requests.mjs';
import { waitStatus } from '../system/wait-status.mjs';
import { nmiAtBranch } from '../system/frame-wait.mjs';
import { WORD_SIGN } from '../constants/bits.mjs';
import { FLAG_MEMORY_8BIT, FLAG_NEGATIVE, FLAG_ZERO } from '../constants/cpu-flags.mjs';

const TEXT_UPLOADS = Object.freeze({
  map: { request: 'mapUpload', branch: 0x81acb2 },
  tileClear: { request: 'tileUpload', branch: 0x81acc0 },
  buffer: { request: 'bufferUpload', branch: 0x81acc6 },
  readback: { request: 'bufferReadback', branch: 0x81accc },
});
export const TEXT_WAIT_BRANCHES = new Set(Object.values(TEXT_UPLOADS).map((u) => u.branch));

// Request a text upload (map, tileClear, buffer or readback) after prepare, in the same
// step, and wait for it. Neither the request nor its wait needs a CPU frame.
export function* requestTextUpload(h, events, kind, prepare) {
  const { wram } = h.a.mem,
    { request, branch } = TEXT_UPLOADS[kind];
  yield () => {
    prepare?.();
    frameRequests(wram)[request][0]++;
  };
  const pending = frameRequests(wram)[request];
  for (let value; (value = pending[0]) !== 0;) {
    // After LDA of a nonzero word in 16-bit mode: Z clear, N from bit 15.
    const status = waitStatus(
      h,
      events,
      FLAG_MEMORY_8BIT | FLAG_ZERO | FLAG_NEGATIVE,
      value & WORD_SIGN ? FLAG_NEGATIVE : 0,
    );
    yield* nmiAtBranch(h, events, branch, status);
  }
}
