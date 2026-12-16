// SPC700 decoder and the sound driver reader for the analysis tools; the opcode table
// and the assembler of the product's loader live in src/platform/audio/spc700.mjs (Book I,
// appendix C, PDF 227-236), the native driver form in src/platform/audio/spc-driver.mjs.
import { VmFault } from '../src/vm/memory.mjs';
import { hex } from '../src/data/rom-bytes.mjs';
import {
  SPC700_OPS,
  spc700Length,
  MEMBIT_ADDRESS_MASK,
  MEMBIT_BIT_SHIFT,
} from '../src/platform/audio/spc700.mjs';
import {
  SPC_DRIVER_ROM,
  SPC_DRIVER_ARAM,
  SPC_DRIVER_LENGTH,
  COMMANDS,
  LOW,
  HIGH,
  ECHO,
  ECHO_LENGTH,
  BITS,
  SINE,
  SINE_LENGTH,
  DSP,
} from '../src/platform/audio/spc-driver.mjs';
import { DRIVER_START } from '../src/platform/audio/sound-driver-memory.mjs';
import { VOICE_COUNT } from '../src/platform/audio/dsp-registers.mjs';
import {
  WORD_MASK,
  HIGH_BYTE_MASK,
  BYTE_MASK,
  BYTE_BITS,
  BYTE_HEX_DIGITS,
  WORD_HEX_DIGITS,
  BYTE_SIGN,
} from '../src/constants/bits.mjs';

export { SPC700_OPS, spc700Length };

// One instruction at pc from bytes (ARAM image starting at base).
export function decodeSpc700(bytes, base, pc) {
  const at = pc - base,
    op = bytes[at],
    length = spc700Length(op),
    b1 = bytes[at + 1],
    b2 = bytes[at + 2];
  let text = SPC700_OPS[op],
    target = null;
  const rel = (v) => (pc + length + (((v & BYTE_MASK) ^ BYTE_SIGN) - BYTE_SIGN)) & WORD_MASK;
  if (/m\.b/.test(text)) {
    const w = b1 | (b2 << BYTE_BITS);
    text = text.replace(
      'm.b',
      `$${hex(w & MEMBIT_ADDRESS_MASK, WORD_HEX_DIGITS)}.${w >> MEMBIT_BIT_SHIFT}`,
    );
  } else if (/dd,ds/.test(text))
    text = text.replace('dd,ds', `$${hex(b2, BYTE_HEX_DIGITS)},$${hex(b1, BYTE_HEX_DIGITS)}`);
  else if (/d,#i/.test(text))
    text = text.replace('d,#i', `$${hex(b2, BYTE_HEX_DIGITS)},#$${hex(b1, BYTE_HEX_DIGITS)}`);
  else if (/,r$/.test(text) && /d/.test(text.split(' ')[1] ?? '')) {
    target = rel(b2);
    text = text.replace(
      /d(\.\d|\+X)?,r/,
      (m, s) => `$${hex(b1, BYTE_HEX_DIGITS)}${s ?? ''},$${hex(target, WORD_HEX_DIGITS)}`,
    );
  } else if (/!a/.test(text)) {
    const w = b1 | (b2 << BYTE_BITS);
    text = text.replace('!a', `$${hex(w, WORD_HEX_DIGITS)}`);
    if (/^(CALL|JMP !a)/.test(SPC700_OPS[op])) target = w;
  } else if (/\br$/.test(text)) {
    target = rel(b1);
    text = text.replace(/\br$/, `$${hex(target, WORD_HEX_DIGITS)}`);
  } else if (/#i/.test(text)) text = text.replace('#i', `#$${hex(b1, BYTE_HEX_DIGITS)}`);
  else if (/\bu\b/.test(text)) {
    target = HIGH_BYTE_MASK | b1;
    text = text.replace(/\bu\b/, `$${hex(b1, BYTE_HEX_DIGITS)}`);
  } else if (/\bd\b|\[d/.test(text)) text = text.replace(/\bd\b/, `$${hex(b1, BYTE_HEX_DIGITS)}`);
  return { pc, op, length, text, target, bytes: Array.from(bytes.subarray(at, at + length)) };
}

// The driver's code ranges between its tables.
const SPC_DRIVER_CODE = [
  [DRIVER_START, LOW],
  [HIGH + COMMANDS, ECHO],
  [ECHO + ECHO_LENGTH, BITS],
  [BITS + VOICE_COUNT, SINE],
  [SINE + SINE_LENGTH, SPC_DRIVER_ARAM + SPC_DRIVER_LENGTH],
];
const DSP_NAMES = new Map(Object.entries(DSP).map(([name, register]) => [register, name]));

export function readSpcDriver(read8) {
  const bytes = Uint8Array.from({ length: SPC_DRIVER_LENGTH }, (_, k) => read8(SPC_DRIVER_ROM + k)),
    at = (a) => bytes[a - SPC_DRIVER_ARAM];
  const echo = Array.from({ length: ECHO_LENGTH }, (_, k) => at(ECHO + k));
  if (echo.at(-1) !== 0 || echo.slice(0, -1).some((r) => !DSP_NAMES.has(r)))
    throw new VmFault('spc_driver_layout_changed', SPC_DRIVER_ROM + ECHO - SPC_DRIVER_ARAM);
  const code = [];
  for (const [from, to] of SPC_DRIVER_CODE) {
    for (let pc = from; pc < to;) {
      const d = decodeSpc700(bytes, SPC_DRIVER_ARAM, pc);
      if (pc + d.length > to)
        throw new VmFault('spc_driver_layout_changed', SPC_DRIVER_ROM + pc - SPC_DRIVER_ARAM);
      code.push(`${hex(pc, WORD_HEX_DIGITS)} ${d.text}`);
      pc += d.length;
    }
  }
  return {
    commands: Array.from({ length: COMMANDS }, (_, y) =>
      hex(at(LOW + y) | (at(HIGH + y) << BYTE_BITS), WORD_HEX_DIGITS),
    ),
    echo_registers: echo.slice(0, -1).map((r) => DSP_NAMES.get(r)),
    voice_bits: Array.from({ length: VOICE_COUNT }, (_, k) => at(BITS + k)),
    vibrato_sine: Array.from(
      { length: SINE_LENGTH },
      (_, k) => (at(SINE + k) ^ BYTE_SIGN) - BYTE_SIGN,
    ),
    code,
  };
}
