import { frameRequestByte, setFrameRequestByte } from './frame-requests.mjs';
// The platform storage of picture upload list fragments between Matrix fields.
// Named Matrix fields retain the bytes they share with upload records. The registry
// routes all fragments here and projects them at their original positions.
import { workOwner } from '../state/work-owner.mjs';
import { matrixByte, setMatrixByte } from '../state/matrix.mjs';
import { taskStop } from '../system/task-stop.mjs';
import * as W from '../data/wram.mjs';
import { BYTE_BITS, BYTE_MASK } from '../constants/bits.mjs';

const words = (count) => Object.freeze({ count, bytes: 2, stride: 2 });
export const TRANSFER_BUFFER_FIELDS = Object.freeze({
  uploadBanksTail: words((W.PICTURE_UPLOAD_SOURCES - W.MATRIX_BLINK - 2) / 2),
  uploadSourcesHead: words((W.MATRIX_NODE_COLUMNS - W.PICTURE_UPLOAD_SOURCES) / 2),
  uploadAddressesTail: words((W.PALETTE_UPLOAD_LIST_BYTES - W.MATRIX_MAP - 2) / 2),
});
const owner = workOwner(
  TRANSFER_BUFFER_FIELDS,
  Object.freeze({
    uploadBanksTail: W.MATRIX_BLINK + 2,
    uploadSourcesHead: W.PICTURE_UPLOAD_SOURCES,
    uploadAddressesTail: W.MATRIX_MAP + 2,
  }),
);
export const transferBuffers = owner.table,
  detachTransferBuffers = owner.detach;
export const TRANSFER_BUFFER_OWNER = Object.freeze({ name: 'transferBuffers', ...owner });
const setRecordByte = (wram, at, value) =>
  owner.setByte(wram, at, value) ||
  setMatrixByte(wram, at, value) ||
  setFrameRequestByte(wram, at, value);

// Picture upload records share game fields while the Matrix runs. The unused
// fragments belong to this platform owner; the other bytes keep their game owner.
// Read and write both through the same guarded record interface without copying.
const UPLOAD_RECORD_LISTS = Object.freeze({
    banks: W.PICTURE_UPLOAD_BANKS,
    sources: W.PICTURE_UPLOAD_SOURCES,
    addresses: W.PICTURE_UPLOAD_SLOTS,
  }),
  UPLOAD_RECORD_BYTES = W.PICTURE_UPLOAD_SOURCES - W.PICTURE_UPLOAD_BANKS;
function uploadRecordAt(list, offset) {
  if (!Number.isInteger(offset) || offset < 0 || offset >= UPLOAD_RECORD_BYTES || offset % 2)
    taskStop('state_index_open', { name: list + 'UploadRecords', index: offset });
  return UPLOAD_RECORD_LISTS[list] + offset;
}
function recordByte(wram, at) {
  return (
    owner.byte(wram, at) ??
    matrixByte(wram, at) ??
    frameRequestByte(wram, at) ??
    taskStop('state_index_open', { name: 'uploadRecords', index: at })
  );
}
export function uploadRecordWord(wram, list, offset) {
  const at = uploadRecordAt(list, offset);
  return recordByte(wram, at) | (recordByte(wram, at + 1) << BYTE_BITS);
}
export function setUploadRecordWord(wram, list, offset, value) {
  const at = uploadRecordAt(list, offset);
  if (
    !setRecordByte(wram, at, value & BYTE_MASK) ||
    !setRecordByte(wram, at + 1, (value >>> BYTE_BITS) & BYTE_MASK)
  )
    taskStop('state_index_open', { name: 'uploadRecords', index: at });
}
