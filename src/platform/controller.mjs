// The SNES controller (phase 6, pad-read): the platform reads the held buttons
// (src/constants/buttons.mjs) for the game. The read waits while HVBJOY bit 0 reports
// the automatic joypad read, then takes the word of controller I (80:9E0B, 80:9E13;
// Book I, book1_text.pdf PDF 146 HVBJOY and PDF 148 the standard controller bits).
// The live device model answers both reads at these original sites in the NMI.
import { taskStop } from '../system/task-stop.mjs';
import { VmFault } from '../vm/memory.mjs';
import { CONTROLLER_BUTTONS } from '../constants/buttons.mjs';
import { HVBJOY, STDCNTRL1L } from '../constants/hardware-registers.mjs';
import { AUTO_CONTROLLER_READ } from '../state/frame-control.mjs';
import { WORD_MASK } from '../constants/bits.mjs';

const AUTO_READ_BUSY = 1,
  STATUS_SITE = 0x809e0b,
  PAD_SITE = 0x809e13;
// A standard controller reports the twelve buttons named in PDF 148 (CONTROLLER_BUTTONS);
// the manual does not name the lower four bits, and the game discards input with them set.
export { CONTROLLER_BUTTONS };

// The buttons held on controller I.
export function readHeldButtons(port) {
  while (port.read(HVBJOY, 2, STATUS_SITE) & AUTO_READ_BUSY);
  return port.read(STDCNTRL1L, 2, PAD_SITE);
}

// The device model's answer to a controller read in the NMI (src/platform/devices.mjs;
// frames: LagFreeFrames of src/vm/frame-events.mjs), or undefined for other reads: the
// automatic read is done, and the pad word for the NMI is latched once (frames.pad(k),
// from zero).
export function controllerRead(frames, address, pc) {
  const offset = address & WORD_MASK;
  if (offset === HVBJOY && pc === STATUS_SITE) return 0;
  if (offset !== STDCNTRL1L || pc !== PAD_SITE) return undefined;
  if (frames.interruptMask === undefined || !(frames.interruptMask & AUTO_CONTROLLER_READ))
    taskStop('frame_joypad_disabled', { pc });
  if (frames.latched === undefined) {
    const word = frames.pad(frames.nmis - 1);
    if (!Number.isInteger(word) || word < 0 || word > WORD_MASK || word & ~CONTROLLER_BUTTONS)
      throw new VmFault('frame_pad_word_required', address, { pc, word });
    frames.latched = word;
  }
  return frames.latched;
}
