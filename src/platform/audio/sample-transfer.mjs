// Sound data transfers to the SNES sound driver. A sound directory's base list and the
// block lists of its sample sets go to the driver as byte pairs: an upload or transfer
// command with the byte count, the destination word, then the data (81:F092, 81:F130).
// Pairs wait for the driver's echo of the command token on port 0 (81:F03A). Directory
// and block list records: src/platform/audio/sound-layout.mjs soundLayout.
//
// The buffered pair and the directory bank are audio work owner fields
// (src/state/audio-work.mjs), projected unchanged; the bank is the ROM bank of the
// original directory, which the content keeps until the transport bytes leave the
// projection (b-sequencer).
import { DRIVER_COMMAND, sendDriverCommand } from './driver-commands.mjs';
import { usTitleArrangement } from './title-arrangement.mjs';
import { soundState } from '../../state/sound.mjs';
import { APUIO0, APUIO1, APUIO2 } from '../../constants/hardware-registers.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_MASK } from '../../constants/bits.mjs';

const ECHO_SITE = 0x81f046,
  FIRST_SITE = 0x81f050,
  SECOND_SITE = 0x81f054,
  TOKEN_SITE = 0x81f058;

// A byte towards the driver (81:F03A): the first of a pair waits, the second sends
// both. Returns the byte the original leaves in A (the byte, or the token).
export function sendSampleByte(wram, port, value) {
  const state = soundState(wram);
  if (state.pairPending === 0) {
    state.pairFirstByte = value;
    state.pairPending = BYTE_MASK;
    return value;
  }
  state.pairPending = 0;
  const token = state.commandToken;
  while (port.read(APUIO0, 1, ECHO_SITE) !== token);
  const next = (token + 1) & BYTE_MASK;
  port.write(APUIO1, state.pairFirstByte, 1, FIRST_SITE);
  port.write(APUIO2, value, 1, SECOND_SITE);
  port.write(APUIO0, next, 1, TOKEN_SITE);
  state.commandToken = next;
  return next;
}

function sendWord(wram, port, value) {
  sendSampleByte(wram, port, value & BYTE_MASK);
  sendSampleByte(wram, port, value >>> BYTE_BITS);
}

// Send the directory's base list as one upload (81:F092): command 01 with the byte
// count, the destination word, the raw bytes and repeated words of its chunks, then a
// zero byte. The directory bank keeps the bank of the directory's original address.
// With usTitleSong the title directory's list carries the US title song arrangement.
export function uploadSoundDirectory(wram, port, directory, usTitleSong = false) {
  soundState(wram).directory.bank = directory.bank;
  const list = usTitleSong ? usTitleArrangement(directory.base) : directory.base;
  sendDriverCommand(wram, port, DRIVER_COMMAND.upload, list.total);
  soundState(wram).pairPending = 0;
  sendWord(wram, port, list.destination);
  for (const { bytes, fill, word } of list.chunks)
    if (bytes) for (const value of bytes) sendSampleByte(wram, port, value);
    else for (let n = 0; n < fill; n++) sendWord(wram, port, word);
  sendSampleByte(wram, port, 0);
}

// Send the block list of the directory's sample set id (81:F130): each chunk as one
// transfer, raw bytes or one repeated word. An id the directory lacks sends nothing.
export function transferSampleSet(wram, port, directory, id) {
  const item = directory.items.find((entry) => entry.id === id);
  if (!item) return;
  const state = soundState(wram);
  let destination = item.list.destination;
  for (const { bytes, fill, word } of item.list.chunks) {
    sendDriverCommand(
      wram,
      port,
      DRIVER_COMMAND.transfer,
      bytes ? bytes.length : (fill * 2) & WORD_MASK,
    );
    state.pairPending = 0;
    sendWord(wram, port, destination);
    if (bytes) {
      let last;
      for (const value of bytes) {
        last = sendSampleByte(wram, port, value);
        // Only the low byte of the destination counts on (81:F1A8).
        destination = (destination & ~BYTE_MASK) | ((destination + 1) & BYTE_MASK);
      }
      // The original sends once more what A holds after the last pair.
      sendSampleByte(wram, port, last);
    } else
      for (let n = 0; n < fill; n++) {
        sendWord(wram, port, word);
        destination = (destination + 2) & WORD_MASK;
      }
  }
}
