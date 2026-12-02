// Matrix picture transfers are an encoded presentation queue for phase 5.
// Control words resolve to the shared Matrix owner. Record offsets, partial
// writes and object overlays remain explicit until the presentation format goes.
import { readStateByte, writeStateByte } from '../state/objects.mjs';
import { workspaceMemory } from '../state/workspace.mjs';
import { workspaceWord } from '../state/workspace-words.mjs';
import {
  DMA_RECORD_BANK,
  DMA_RECORD_BYTES,
  DMA_RECORD_COUNT,
  DMA_RECORD_SOURCE,
  DMA_RECORD_VMAINC,
  DMA_RECORD_VRAM,
  MATRIX_DMA_END,
  MATRIX_DMA_RECORDS,
} from '../data/wram.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_BITS, WORD_MASK } from '../constants/bits.mjs';
import { VMAINC_INCREMENT_AFTER_HIGH } from '../constants/ppu.mjs';

const controls = new WeakMap();
function queueControl(wram) {
  let control = controls.get(wram);
  if (!control) {
    const raw = workspaceMemory(wram);
    control = Object.defineProperties(
      {},
      {
        end: workspaceWord(raw, MATRIX_DMA_END),
        pending: workspaceWord(raw, MATRIX_DMA_RECORDS),
      },
    );
    controls.set(wram, control);
  }
  return control;
}
const readRecordWord = (wram, at) =>
  readStateByte(wram, at) | (readStateByte(wram, at + 1) << BYTE_BITS);
const writeRecordWord = (wram, at, value) => {
  writeStateByte(wram, at, value & BYTE_MASK);
  writeStateByte(wram, at + 1, (value >>> BYTE_BITS) & BYTE_MASK);
};

// Queue a copy of bytes from source (long address) to VRAM word address for the NMI.
// The record keeps the original eight-byte layout; a zero count ends the list.
export function queueVramCopy(wram, bytes, source, address) {
  const control = queueControl(wram),
    at = control.end;
  writeRecordWord(wram, DMA_RECORD_COUNT + at, bytes);
  writeStateByte(wram, DMA_RECORD_VMAINC + at, VMAINC_INCREMENT_AFTER_HIGH);
  writeStateByte(wram, DMA_RECORD_BANK + at, source >>> WORD_BITS);
  writeRecordWord(wram, DMA_RECORD_SOURCE + at, source & WORD_MASK);
  writeRecordWord(wram, DMA_RECORD_VRAM + at, address);
  writeRecordWord(wram, DMA_RECORD_COUNT + DMA_RECORD_BYTES + at, 0);
  control.end = at + DMA_RECORD_BYTES;
}
// The queued copies one after another for the video interface's copyToVram, then an empty queue.
export function sendVramCopies(wram, video) {
  const control = queueControl(wram);
  if (control.pending !== 0) {
    let at = 0;
    const transfer = { bytes: 0, increment: 0, source: 0, address: 0 };
    video.copyToVram(() => {
      transfer.bytes = readRecordWord(wram, DMA_RECORD_COUNT + at);
      if (transfer.bytes === 0) return null;
      transfer.increment = readStateByte(wram, DMA_RECORD_VMAINC + at);
      transfer.source =
        (readStateByte(wram, DMA_RECORD_BANK + at) << WORD_BITS) |
        readRecordWord(wram, DMA_RECORD_SOURCE + at);
      transfer.address = readRecordWord(wram, DMA_RECORD_VRAM + at);
      at += DMA_RECORD_BYTES;
      return transfer;
    });
    control.end = 0;
    control.pending = 0;
  }
}
