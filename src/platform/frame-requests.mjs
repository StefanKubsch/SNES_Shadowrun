// Transfer request mailboxes consumed and acknowledged by the platform NMI jobs.
// Window and portrait producers publish neutral requests here; Matrix copy producers
// share this storage with the picture source list. The registry and projection use
// these arrays, so request publication, byte aliases and acknowledgements stay ordered.
import { workOwner } from '../state/work-owner.mjs';
import * as W from '../data/wram.mjs';

export const MATRIX_COPY_END = 0x1748,
  MATRIX_COPIES_PENDING = 0x174a;
const word = Object.freeze({ count: 1, bytes: 2, stride: 2 });
export const FRAME_REQUEST_FIELDS = Object.freeze({
  paletteUpload: word,
  paletteCount: word,
  paletteRequestPointer: word,
  paletteRequestSlot: word,
  objectPaletteBytes: word,
  jobs: word,
  tileUpload: word,
  mapUpload: word,
  bufferUpload: word,
  bufferReadback: word,
  clearTile: word,
  tileBytes: word,
  bufferTile: word,
  bufferBytes: word,
  portraitRequest: word,
  portraitPaletteStart: word,
  copyEnd: word,
  copiesPending: word,
});
const owner = workOwner(
  FRAME_REQUEST_FIELDS,
  Object.freeze({
    paletteUpload: W.SCENE_PALETTE_UPLOAD,
    paletteCount: W.SCENE_PALETTE_COUNT,
    paletteRequestPointer: W.PALETTE_REQUEST_POINTER,
    paletteRequestSlot: W.PALETTE_REQUEST_SLOT,
    objectPaletteBytes: W.PALETTE_UPLOAD_LIST_BYTES,
    jobs: W.NMI_JOB_LISTS,
    tileUpload: W.TEXT_TILE_UPLOAD,
    mapUpload: W.TEXT_MAP_UPLOAD,
    bufferUpload: W.TEXT_BUFFER_UPLOAD,
    bufferReadback: W.TEXT_BUFFER_READBACK,
    clearTile: W.TEXT_CLEAR_TILE,
    tileBytes: W.TEXT_TILE_UPLOAD_BYTES,
    bufferTile: W.TEXT_BUFFER_TILE,
    bufferBytes: W.TEXT_BUFFER_BYTES,
    portraitRequest: W.PORTRAIT_UPLOAD_REQUEST,
    portraitPaletteStart: W.PORTRAIT_PALETTE_START,
    copyEnd: MATRIX_COPY_END,
    copiesPending: MATRIX_COPIES_PENDING,
  }),
);
export const frameRequests = owner.table,
  detachFrameRequests = owner.detach,
  frameRequestByte = owner.byte,
  setFrameRequestByte = owner.setByte;
export const FRAME_REQUEST_OWNER = Object.freeze({ name: 'frameRequests', ...owner });
