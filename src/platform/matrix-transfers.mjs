import { MATRIX_PRESENTATION_BUFFERS } from './matrix-buffers.mjs';
// Matrix layer copies queued for the NMI: map edits on the near layer, typed text rows and
// gauges on the text layer. A record names its source buffer in the Matrix bank, the layer
// and the word position in the layer's map; sendLayerCopies resolves them to the long
// source address and the VRAM word (src/platform/matrix-video.mjs) and copies them in
// queue order with the increment after the high byte (VMAINC, Book I PDF 120, 2-27-6).
// Control words resolve to the shared Matrix owner. The records keep the original eight
// byte spacing in the object table's storage: count word (+0), layer byte (+2), source
// offset word (+4) and map position word (+6); a zero count ends the list.
import { ownedField } from '../state/named-fields.mjs';
import { frameRequests } from './frame-requests.mjs';
import {
  OBJECT_FIELDS,
  OBJECT_SLOTS,
  objectTable,
  readStateByte,
  writeStateByte,
} from '../state/objects.mjs';
import { matrixBankAddress, setMatrixBankWord } from '../state/matrix-bank.mjs';
import { matrixLayerWord, matrixTileEntry } from './matrix-video.mjs';
import { BYTE_BITS, BYTE_MASK } from '../constants/bits.mjs';
import { VMAINC_INCREMENT_AFTER_HIGH } from '../constants/ppu.mjs';

// The copy records in work RAM from 7E:113E, eight bytes apart; they overlap the
// object picture change array.
export const MATRIX_COPY_BYTE_COUNT = 0x113e;
export const MATRIX_COPY_LAYER = 0x1140;
export const MATRIX_COPY_SOURCE = 0x1142;
export const MATRIX_COPY_POSITION = 0x1144;
export const MATRIX_COPY_RECORD_BYTES = 8;

const RECORD_LAYER = MATRIX_COPY_LAYER,
  RECORD_POSITION = MATRIX_COPY_POSITION,
  LAYER_CODES = Object.freeze({ near: 0, far: 1, text: 2 }),
  LAYER_NAMES = Object.freeze(['near', 'far', 'text']),
  MAP_EDIT_BYTES = 2,
  MAP_PALETTE_SHIFT = 10;

const controls = new WeakMap();
function queueControl(wram) {
  let control = controls.get(wram);
  if (!control) {
    control = Object.defineProperties(
      {},
      {
        end: ownedField(wram, frameRequests, 'copyEnd'),
        pending: ownedField(wram, frameRequests, 'copiesPending'),
      },
    );
    controls.set(wram, control);
  }
  return control;
}
// Copy records are a view of live object fields, never a second byte buffer.
// Resolve aligned words directly; odd and out-of-table original indices retain
// the byte boundary, including the unused high byte of the layer word.
const objectWords = [];
for (const [name, base] of Object.entries(OBJECT_FIELDS))
  for (let index = 0; index < OBJECT_SLOTS; index++)
    objectWords[base + index * Uint16Array.BYTES_PER_ELEMENT] = { name, index };
const readRecordWord = (wram, at) => {
  const field = objectWords[at];
  return field
    ? objectTable(wram)[field.name][field.index]
    : readStateByte(wram, at) | (readStateByte(wram, at + 1) << BYTE_BITS);
};
const readRecordByte = (wram, at) => {
  const field = objectWords[at];
  return field ? objectTable(wram)[field.name][field.index] & BYTE_MASK : readStateByte(wram, at);
};
const writeRecordByte = (wram, at, value) => {
  const field = objectWords[at];
  if (field) {
    const words = objectTable(wram)[field.name];
    words[field.index] = (words[field.index] & ~BYTE_MASK) | value;
  } else writeStateByte(wram, at, value);
};
const writeRecordWord = (wram, at, value) => {
  const field = objectWords[at];
  if (field) {
    objectTable(wram)[field.name][field.index] = value;
    return;
  }
  writeStateByte(wram, at, value & BYTE_MASK);
  writeStateByte(wram, at + 1, (value >>> BYTE_BITS) & BYTE_MASK);
};

// Queue a copy of bytes from the buffer at source (an offset in the Matrix bank) to the
// map of layer ('near', 'far' or 'text') from word position on.
export function queueLayerCopy(wram, bytes, source, layer, position) {
  const control = queueControl(wram),
    at = control.end;
  writeRecordWord(wram, MATRIX_COPY_BYTE_COUNT + at, bytes);
  writeRecordByte(wram, RECORD_LAYER + at, LAYER_CODES[layer]);
  writeRecordWord(wram, MATRIX_COPY_SOURCE + at, source);
  writeRecordWord(wram, RECORD_POSITION + at, position);
  writeRecordWord(wram, MATRIX_COPY_BYTE_COUNT + MATRIX_COPY_RECORD_BYTES + at, 0);
  control.end = at + MATRIX_COPY_RECORD_BYTES;
}
// Queue a changed map word (tile and attributes) for the near layer at word position: its
// tile map word goes to the edit ring at the byte offset edit, which the copy reads.
export function queueMapEdit(mem, wram, edit, position, value, palette = 0) {
  const source = MATRIX_PRESENTATION_BUFFERS.mapEdits + edit;
  setMatrixBankWord(mem, source, matrixTileEntry(value | (palette << MAP_PALETTE_SHIFT)));
  queueLayerCopy(wram, MAP_EDIT_BYTES, source, 'near', position);
}
// The queued copies one after another for the video interface's copyToVram, then an empty queue.
export function sendLayerCopies(wram, video) {
  const control = queueControl(wram);
  if (control.pending !== 0) {
    let at = 0;
    const transfer = { bytes: 0, increment: VMAINC_INCREMENT_AFTER_HIGH, source: 0, address: 0 };
    video.copyToVram(() => {
      transfer.bytes = readRecordWord(wram, MATRIX_COPY_BYTE_COUNT + at);
      if (transfer.bytes === 0) return null;
      transfer.source = matrixBankAddress(readRecordWord(wram, MATRIX_COPY_SOURCE + at));
      transfer.address = matrixLayerWord(
        LAYER_NAMES[readRecordByte(wram, RECORD_LAYER + at)],
        readRecordWord(wram, RECORD_POSITION + at),
      );
      at += MATRIX_COPY_RECORD_BYTES;
      return transfer;
    });
    control.end = 0;
    control.pending = 0;
  }
}
