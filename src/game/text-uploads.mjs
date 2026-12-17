// The text uploads the window code requests from the game NMI, which sends them in
// 81:A9E1 (clearTextTiles in src/platform/frame-uploads.mjs): the window map, the clear
// of a window's text tiles, the text buffer and its read back. A request counts up and
// the caller waits until the NMI takes it, as the original's loops at 81:ACAF, ACBD, ACC3
// and ACC9, the named text waits of the frame model (src/vm/frame-events.mjs) that
// instant text can service at once (src/game/instant-text.mjs).
import { frameRequests } from '../platform/frame-requests.mjs';
import { nmiAtWait } from '../system/frame-wait.mjs';

const TEXT_UPLOADS = Object.freeze({
  map: { request: 'mapUpload', wait: 'textMap' },
  tileClear: { request: 'tileUpload', wait: 'textTileClear' },
  buffer: { request: 'bufferUpload', wait: 'textBuffer' },
  readback: { request: 'bufferReadback', wait: 'textReadback' },
});

// Request a text upload (map, tileClear, buffer or readback) after prepare, in the same
// step, and wait for it. Neither the request nor its wait needs a CPU frame.
export function* requestTextUpload(h, events, kind, prepare) {
  const { wram } = h.a.mem,
    { request, wait } = TEXT_UPLOADS[kind];
  yield () => {
    prepare?.();
    frameRequests(wram)[request][0]++;
  };
  const pending = frameRequests(wram)[request];
  while (pending[0] !== 0) yield* nmiAtWait(h, events, wait);
}
