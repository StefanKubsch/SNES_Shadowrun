// SPC700 sound driver (docs/ROM-FREE.md, step 2; docs/SOUND-DRIVER.md): F07F
// sends the 0C55 bytes of ROM 97:8000 through EFA5 and the IPL to ARAM $0200.
// The native driver src/platform/audio/sound-driver.mjs replaces the code but reads its
// tables from ARAM, and src/platform/audio/apu.mjs accepts only this exact program
// (apu_program_unknown), so the bytes stay the original ones. Native form
// assets/vm-spc-driver.json:
// - commands: the 26 targets of the command dispatch, low bytes at $02C8,
//   high bytes at $02E2 (patched into CALL $02C2),
// - echo_registers: the DSP register list at $03B5 for the echo header of
//   $0366, which writes header bytes 2 on to the registers from $03B7 on
//   (EFB, ESA, EDL, FIR C0 to C7, FLG; Book I PDF 168/176/177); $03B5/$03B6
//   name EVOL L/R, whose header bytes go to $22/$23 instead. A zero ends the
//   list,
// - voice_bits: the bit of each voice at $0471,
// - vibrato_sine: 64 signed steps at $0E14 (vibrato $0DBF),
// - code: every other byte as one instruction per line, "address text" in
//   the form of src/platform/audio/spc700.mjs. That includes the 16 bytes at $0348, a
//   port poll no path reaches.
// Every byte keeps its address (spc_driver_layout_changed).
import { VmFault } from '../../vm/memory.mjs';
import { assembleSpc700 } from './spc700.mjs';
import { BYTE_MASK, BYTE_BITS, HEX_RADIX, INT8_MAX, INT8_MIN } from '../../constants/bits.mjs';
import {
  EDL,
  EFB,
  ESA,
  EVOL_L,
  EVOL_R,
  FLG,
  VOICE_COUNT,
  FIR_TAP_COUNT,
  FIR_COEFFICIENT,
  REGISTER_ROW_SHIFT,
} from './dsp-registers.mjs';

export const SPC_DRIVER_ROM = 0x978000,
  SPC_DRIVER_ARAM = 0x0200,
  SPC_DRIVER_LENGTH = 0x0c55;
export const COMMANDS = 26,
  LOW = 0x02c8,
  HIGH = 0x02e2,
  ECHO = 0x03b5,
  ECHO_LENGTH = 15,
  BITS = 0x0471,
  SINE = 0x0e14,
  SINE_LENGTH = 64;
// The DSP registers the echo header list may name (src/platform/audio/dsp-registers.mjs).
export const DSP = {
  EVOL_L,
  EVOL_R,
  EFB,
  ESA,
  EDL,
  FLG,
  ...Object.fromEntries(
    Array.from({ length: FIR_TAP_COUNT }, (_, k) => [
      `C${k}`,
      (k << REGISTER_ROW_SHIFT) | FIR_COEFFICIENT,
    ]),
  ),
};
// The driver bytes from the native form, in ARAM order.
export function spcDriverBytes(file) {
  const bytes = new Uint8Array(SPC_DRIVER_LENGTH),
    set = new Uint8Array(SPC_DRIVER_LENGTH);
  const fail = (a) => {
    throw new VmFault('spc_driver_layout_changed', SPC_DRIVER_ROM + a - SPC_DRIVER_ARAM);
  };
  const put = (a, v) => {
    if (
      a < SPC_DRIVER_ARAM ||
      a >= SPC_DRIVER_ARAM + SPC_DRIVER_LENGTH ||
      set[a - SPC_DRIVER_ARAM] ||
      !Number.isInteger(v)
    )
      fail(a);
    bytes[a - SPC_DRIVER_ARAM] = v & BYTE_MASK;
    set[a - SPC_DRIVER_ARAM] = 1;
  };
  const { commands, echo_registers: echo, voice_bits: bits, vibrato_sine: sine, code } = file ?? {};
  if (
    commands?.length !== COMMANDS ||
    echo?.length !== ECHO_LENGTH - 1 ||
    bits?.length !== VOICE_COUNT ||
    sine?.length !== SINE_LENGTH ||
    !Array.isArray(code)
  )
    fail(SPC_DRIVER_ARAM);
  commands.forEach((t, y) => {
    if (!/^[0-9A-F]{4}$/.test(t)) fail(LOW + y);
    put(LOW + y, parseInt(t, HEX_RADIX) & BYTE_MASK);
    put(HIGH + y, parseInt(t, HEX_RADIX) >> BYTE_BITS);
  });
  [...echo.map((name) => DSP[name] ?? fail(ECHO)), 0].forEach((r, k) => put(ECHO + k, r));
  bits.forEach((v, k) => put(BITS + k, v >= 0 && v <= BYTE_MASK ? v : NaN));
  sine.forEach((v, k) => put(SINE + k, v >= INT8_MIN && v <= INT8_MAX ? v : NaN));
  for (const line of code) {
    const m = /^([0-9A-F]{4}) (.+)$/.exec(line ?? '');
    if (!m) fail(SPC_DRIVER_ARAM);
    const pc = parseInt(m[1], HEX_RADIX),
      instruction = assembleSpc700(m[2], pc);
    if (!instruction)
      throw new VmFault('spc_driver_line_unknown', SPC_DRIVER_ROM + pc - SPC_DRIVER_ARAM, { line });
    instruction.forEach((v, k) => put(pc + k, v));
  }
  const gap = set.indexOf(0);
  if (gap >= 0) fail(SPC_DRIVER_ARAM + gap);
  return bytes;
}
