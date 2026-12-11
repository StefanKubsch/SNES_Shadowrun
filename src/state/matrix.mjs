// Independent matrix work fields and decker state. Object-backed prefixes and
// scene-backed fonts, maps, text rows and gauges retain their existing owners.
// Speed/position tails split at those owners; draw-list and NMI/VRAM queues
// overlay these same fields in ordinary rooms. No duplicated matrix byte store.
import { STATE_LAYOUT } from './state-layout.mjs';
import * as W from '../data/wram.mjs';
import { workOwner } from './work-owner.mjs';
import { joinedWord, ownedByte, ownedField } from './named-fields.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { BYTE_BITS, BYTE_MASK } from '../constants/bits.mjs';
const field = (count = 1, bytes = 2, stride = bytes) => Object.freeze({ count, bytes, stride });
export const MATRIX_FIELDS = Object.freeze({
  textPointer: field(),
  textPointerBank: field(1, 1),
  textBusy: field(),
  textQueueEnd: field(),
  textQueueStart: field(),
  scrollX: field(),
  scrollY: field(),
  farScrollX: field(),
  farScrollY: field(),
  mapEdit: field(),
  state: field(),
  clock: field(),
  frames: field(),
  foughtIc: field(),
  icCounted: field(),
  copyEnd: field(),
  copiesPending: field(),
  memoryLimit: field(),
  memoryShown: field(),
  memory: field(),
  deathCounter: field(),
  health: field(),
  cpuBits: field(),
  dataBits: field(),
  downloadBits: field(),
  mapOffset: field(),
  blink: field(),
  deckerRecord: field(),
  speedXTail: field((W.MATRIX_SPEED_Y - W.DRAW_LIST_INDEX) / 2),
  speedYHead: field((W.OBJECT_NUMBER - W.MATRIX_SPEED_Y) / 2),
  personaXTail: field((W.MATRIX_PERSONA_Y - W.NMI_JOB_LISTS) / 2),
  personaY: field(W.MATRIX_OBJECT_END / 2),
  animation: field(W.MATRIX_OBJECT_END / 2),
  animationStep: field(W.MATRIX_OBJECT_END / 2),
  animationClock: field(W.MATRIX_OBJECT_END / 2),
  animationSpeed: field(W.MATRIX_OBJECT_END / 2),
  uploadBanksTail: field((W.PICTURE_UPLOAD_SOURCES - W.MATRIX_BLINK - 2) / 2),
  uploadSourcesHead: field((W.MATRIX_NODE_COLUMNS - W.PICTURE_UPLOAD_SOURCES) / 2),
  nodeColumns: field((W.MATRIX_NODE_ROWS - W.MATRIX_NODE_COLUMNS) / 2),
  nodeRows: field((W.MATRIX_TEXT_BUSY - W.MATRIX_NODE_ROWS) / 2),
  textQueueAddresses: field(8, 2, 4),
  textQueueBanks: field(8, 2, 4),
  uploadAddressesTail: field((W.PALETTE_UPLOAD_LIST_BYTES - W.MATRIX_MAP - 2) / 2),
  deckerHealth: field(1, 1),
  computerSkill: field(1, 1),
  deckerMemory: field(1, 1),
  extraNodes: field(1, 1),
  system: field(1, 1),
  messages: field(1, 1),
  deckerDownloads: field(1, 1),
  deckerData: field(1, 1),
});
const owner = workOwner(MATRIX_FIELDS, STATE_LAYOUT.matrix);
export const matrixState = owner.table,
  detachMatrix = owner.detach,
  matrixByte = owner.byte,
  setMatrixByte = owner.setByte;

// The word at direct page 35: the Matrix text pointer's high byte and its bank. The
// scratch probe (step 265) finds frame state there only while a Matrix text is typed;
// elsewhere the animation pass (picture cursor), the action box query, the sprite pass
// and the scene builder use it within a frame, so it stays one storage for all.
export function textPointerUpperWord(wram) {
  return joinedWord(
    ownedByte(wram, matrixState, 'textPointer', 0, 1),
    ownedField(wram, matrixState, 'textPointerBank'),
  );
}
// Its low byte alone (direct page 35).
export const textPointerUpperByte = (wram) => ownedByte(wram, matrixState, 'textPointer', 0, 1);

// Outside the Matrix the frame's VRAM upload records (animation.mjs queues them,
// frame-jobs.mjs sends them) use these fields' storage: one word per record in each
// of three lists, source bank, source address and VRAM word address. One owner holds
// both uses in turn. A record index is a word offset; outside the lists, or on a byte
// no Matrix field holds, the task stops.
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
  return owner.byte(wram, at) ?? taskStop('state_index_open', { name: 'uploadRecords', index: at });
}
export function uploadRecordWord(wram, list, offset) {
  const at = uploadRecordAt(list, offset);
  return recordByte(wram, at) | (recordByte(wram, at + 1) << BYTE_BITS);
}
export function setUploadRecordWord(wram, list, offset, value) {
  const at = uploadRecordAt(list, offset);
  if (
    !owner.setByte(wram, at, value & BYTE_MASK) ||
    !owner.setByte(wram, at + 1, (value >>> BYTE_BITS) & BYTE_MASK)
  )
    taskStop('state_index_open', { name: 'uploadRecords', index: at });
}
