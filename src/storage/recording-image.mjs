// The recording format's state check. Recordings (shadowrun-recording-1, see
// src/browser/recording.mjs and docs/RECORDING.md) store an FNV-1a hash of the original
// 128 KiB WRAM image every CHECK_EVERY NMIs. This adapter owns that compatibility: it
// hashes the image the byte boundary projects from the named state owners, byte by
// byte in address order, so existing recordings keep replaying. Game and browser
// code know nothing of this layout.
import { readStateByte } from '../state/objects.mjs';
import { FNV_OFFSET, fnv1a } from '../data/fnv.mjs';

const CHUNK_BYTES = 0x1000;
// FNV-1a over the projected WRAM image.
export function recordingStateHash(wram) {
  const chunk = new Uint8Array(CHUNK_BYTES);
  let hash = FNV_OFFSET;
  for (let start = 0; start < wram.length; start += CHUNK_BYTES) {
    const bytes = Math.min(CHUNK_BYTES, wram.length - start);
    for (let offset = 0; offset < bytes; offset++)
      chunk[offset] = readStateByte(wram, start + offset);
    hash = fnv1a(bytes === CHUNK_BYTES ? chunk : chunk.subarray(0, bytes), hash);
  }
  return hash;
}
