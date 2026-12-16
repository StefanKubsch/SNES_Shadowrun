// The SNES side of the game's interrupt mask (src/state/frame-control.mjs) and of the
// wait for the end of the vertical blank. Book I PDF 140 (2-28-1): NMITIMEN bit 7
// enables the NMI at the start of the vertical blank, bit 0 the automatic controller
// read; PDF 146 (2-28-7): HVBJOY bit 7 is set during the vertical blank. The mask
// keeps the register's layout (FRAME_INTERRUPT = bit 7, AUTO_CONTROLLER_READ = bit 0),
// so it is written unchanged. The device model of live play (src/platform/devices.mjs)
// tells the reads apart by site, the address of the original instruction.
import { HVBJOY, HVBJOY_VBLANK, NMITIMEN } from '../constants/hardware-registers.mjs';

// The vertical blank poll of the frame wait (81:EEC2).
const VBLANK_POLL_SITE = 0x81eec2;

// Set the interrupts of mask by the instruction at site.
export function setInterrupts(port, mask, site) {
  port.write(NMITIMEN, mask, 1, site);
}
// Wait until the vertical blank has ended (the frame wait with the frame interrupt off).
export function waitForVblankEnd(port) {
  while (port.read(HVBJOY, 1, VBLANK_POLL_SITE) & HVBJOY_VBLANK);
}
