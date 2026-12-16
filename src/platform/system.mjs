// The SNES system registers of the power-on reset 00:E382 and of the game screen's
// FastROM selection (docs/BOOT-SERVICE-COMPOSITION.md). The game asks for the reset and
// keeps its residue as game state (src/state/boot.mjs). MEMSEL bit 0 selects the 3.58 MHz
// access to banks 80-BF from 8000 and C0-FF (Book I PDF 144, 2-28-5).
import {
  INIDISP,
  OBJSEL,
  BGMODE,
  BG34NBA,
  BG1HOFS,
  VMAINC,
  M7SEL,
  M7A,
  M7B,
  M7C,
  M7D,
  M7X,
  M7Y,
  CGADD,
  W12SEL,
  CGSWSEL,
  CGADSUB,
  COLDATA,
  SETINI,
  NMITIMEN,
  WRIO,
  MDMAEN,
  HDMAEN,
  MEMSEL,
} from '../constants/hardware-registers.mjs';

import {
  INIDISP_FORCED_BLANK,
  COLDATA_RED,
  COLDATA_GREEN,
  COLDATA_BLUE,
} from '../constants/ppu.mjs';

// Register resets 80:E3FA and 81:EE4F: all WRIO outputs high, COLDATA 0 on all three
// components, colour math prevented everywhere (CGWSEL bits 4-5 = 3,
// proof/video/ppu-frame.mjs) and FastROM.
const WRIO_ALL_HIGH = 0xff,
  CGSWSEL_MATH_PREVENTED = 0x30,
  MEMSEL_FAST_ROM = 1;

// Sites are the original store instructions. Power-on runs the reset in bank 00, so
// the device model sees their 16-bit offsets, as for the register-level reset. The
// original also clears the four audio ports (E38C to E395); the sound player
// (src/audio/sequencer.mjs) has no ports, so those stores are left out.
const STOP_SITES = [
    [NMITIMEN, 0xe383],
    [HDMAEN, 0xe386],
    [MDMAEN, 0xe389],
  ],
  INIDISP_SITE = 0xe39a,
  OBJECT_SITE = 0xe3a7,
  VRAM_PORT_SITE = 0xe3aa,
  BG_MODE_SITE = 0xe3b2,
  SCROLL_LOW_SITE = 0xe3b5,
  SCROLL_HIGH_SITE = 0xe3b8,
  // Mode 7 matrix: A and D = 1.0 (high byte 1), B, C, X and Y = 0.
  MODE7_WRITES = [
    [M7SEL, 0, 0xe3be],
    [CGADD, 0, 0xe3c1],
    [M7A, 0, 0xe3c6],
    [M7A, 1, 0xe3c9],
    [M7B, 0, 0xe3cc],
    [M7B, 0, 0xe3cf],
    [M7C, 0, 0xe3d2],
    [M7C, 0, 0xe3d5],
    [M7D, 0, 0xe3d8],
    [M7D, 1, 0xe3db],
    [M7X, 0, 0xe3de],
    [M7X, 0, 0xe3e1],
    [M7Y, 0, 0xe3e4],
    [M7Y, 0, 0xe3e7],
    [SETINI, 0, 0xe3ea],
  ],
  WINDOW_SITE = 0xe3ef,
  CPU_PORT_SITE = 0xe3f2,
  FINAL_WRITES = [
    [WRIO, WRIO_ALL_HIGH, 0xe3fa],
    [COLDATA, COLDATA_RED | COLDATA_GREEN | COLDATA_BLUE, 0xe3ff],
    [CGSWSEL, CGSWSEL_MATH_PREVENTED, 0xe404],
  ],
  // The 16-bit store of A = 1 also clears the register after MEMSEL.
  MEMSEL_SITE = 0xe414;

// The reset's hardware writes in their original order, through the hardware port
// (src/system/hardware-port.mjs); onBlank runs where the original leaves its two stack
// bytes, after the forced blank. It takes and leaves no CPU context; the startup
// 80:A133 follows directly.
export function resetHardware(port, onBlank) {
  const write = (register, value, site, width = 1) => port.write(register, value, width, site);
  for (const [register, site] of STOP_SITES) write(register, 0, site);
  write(INIDISP, INIDISP_FORCED_BLANK, INIDISP_SITE);
  onBlank();
  // OBJSEL, OAMADDL/H and VMAINC, VMADDL/H, from the highest register down.
  for (let x = 2; x >= 0; x--) {
    write(OBJSEL + x, 0, OBJECT_SITE);
    write(VMAINC + x, 0, VRAM_PORT_SITE);
  }
  // BGMODE to BG34NBA, and both writes of the scroll registers BG1HOFS to BG4VOFS.
  for (let x = BG34NBA - BGMODE; x >= 0; x--) {
    write(BGMODE + x, 0, BG_MODE_SITE);
    write(BG1HOFS + x, 0, SCROLL_LOW_SITE);
    write(BG1HOFS + x, 0, SCROLL_HIGH_SITE);
  }
  for (const [register, value, site] of MODE7_WRITES) write(register, value, site);
  // W12SEL to CGADSUB, and NMITIMEN to the same offset ($4200-$420E).
  for (let x = CGADSUB - W12SEL; x >= 0; x--) {
    write(W12SEL + x, 0, WINDOW_SITE);
    write(NMITIMEN + x, 0, CPU_PORT_SITE);
  }
  for (const [register, value, site] of FINAL_WRITES) write(register, value, site);
  write(MEMSEL, MEMSEL_FAST_ROM, MEMSEL_SITE, 2);
}
// Select the fast ROM access by the instruction at site (the game screen, 80:962D).
export function enableFastRom(port, site) {
  port.write(MEMSEL, MEMSEL_FAST_ROM, 1, site);
}
