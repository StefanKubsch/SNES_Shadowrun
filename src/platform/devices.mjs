// The register side of the live device model: the answers to the system register reads
// that game code still makes at original sites, and the register writes that reach the
// lag-free frames (src/vm/frame-events.mjs), the audio unit and the picture back end.
//
// In the NMI the model answers exactly three device reads with a pinned PC:
//   00:C118 LDA $4210 (WORD)  value dead, TSC at C11B overwrites A and N/Z
//   80:9E0B LDA $4212 (WORD)  AND #$0001 at 9E0E; bit 0 = 0, pad read done
//   80:9E13 LDA $4218 (WORD)  input pad word latched once per NMI
// The two controller reads are answered by src/platform/controller.mjs.
// Book I PDF 140 (2-28-1) NMITIMEN, 145 (2-28-6) RDNMI, 146 (2-28-7) HVBJOY,
// 148 (2-28-9) pad bits. All other reads remain observation limits.
import { controllerRead } from './controller.mjs';
import { LagFreeFrames } from '../vm/frame-events.mjs';
import { VmFault } from '../vm/memory.mjs';
import { WORD_BITS, WORD_MASK, BYTE_MASK, BYTE_BITS } from '../constants/bits.mjs';
import { BANK_WITHOUT_IO } from '../constants/memory-map.mjs';
import { FRAME_INTERRUPT } from '../state/frame-control.mjs';
import {
  APUIO0,
  APUIO3,
  HVBJOY,
  MDMAEN,
  MPYH,
  MPYL,
  NMITIMEN,
  OPHCT,
  OPVCT,
  RDNMI,
  RDVRAMH,
  SLHV,
  STAT77,
  STAT78_PAL,
} from '../constants/hardware-registers.mjs';

// Is the address in a bank with the system area (registers)?
const inSystemArea = (address) => !((address >>> WORD_BITS) & BANK_WITHOUT_IO);
const EMPTY = Object.freeze([]);

// The interrupt mask after a device write (BYTE or WORD across NMITIMEN, whose layout the
// mask keeps; src/platform/interrupts.mjs).
export function interruptMaskAfterWrite(current, address, value, width) {
  if (!inSystemArea(address)) return current;
  for (let n = 0; n < width; n++)
    if (((address + n) & WORD_MASK) === NMITIMEN) current = (value >>> (BYTE_BITS * n)) & BYTE_MASK;
  return current;
}

export const NMI_MARK_PC = 0x00c118; // LDA $4210 at NMI entry C112
// A device read in the NMI of the lag-free frames, or undefined outside it and for
// other reads.
export function nmiRead(frames, address, width, pc) {
  if (!frames.inNmi || width !== 2) return undefined;
  const offset = address & WORD_MASK;
  if (offset === RDNMI && pc === NMI_MARK_PC) return 0;
  return controllerRead(frames, address, pc);
}

// Replacement for the H/V counter (user decision 2026-10-20, STRATEGY.md):
// the random routine C560 uses only the bytes of EOR 213C (80:C572) and EOR 213D
// (80:C57F); their value depends on CPU time, which the lag-free model does not
// know. xorshift32 returns one byte per read; the same seed gives the same
// sequence. This is explicitly not an original value.
const DEFAULT_COUNTER_SEED = 0x5eed1234,
  UINT32_MAX = 0xffffffff,
  // Marsaglia's xorshift32 shift triple.
  XORSHIFT_A = 13,
  XORSHIFT_B = 17,
  XORSHIFT_C = 5;
export function counterBytes(seed = DEFAULT_COUNTER_SEED) {
  if (!Number.isInteger(seed) || seed <= 0 || seed > UINT32_MAX)
    throw new VmFault('frame_counter_seed_required');
  let x = seed >>> 0;
  return () => {
    x ^= x << XORSHIFT_A;
    x >>>= 0;
    x ^= x >>> XORSHIFT_B;
    x ^= x << XORSHIFT_C;
    x >>>= 0;
    return x & BYTE_MASK;
  };
}
// The random draw's reads (80:C560): the latch (its value is not used), then the
// horizontal and the vertical counter byte.
const DEAD_LATCH_PC = 0x80c566,
  HORIZONTAL_PC = 0x80c572,
  VERTICAL_PC = 0x80c57f;
const COUNTER_READS = new Map([
  [HORIZONTAL_PC, OPHCT],
  [VERTICAL_PC, OPVCT],
]);
// The random draw's counter reads, in the original's order: the latch, then the
// horizontal and the vertical counter byte.
export const latchBeamCounters = (port) => port.read(SLHV, 1, DEAD_LATCH_PC);
export const horizontalCounter = (port) => port.read(OPHCT, 1, HORIZONTAL_PC);
export const verticalCounter = (port) => port.read(OPVCT, 1, VERTICAL_PC);
// 81:D7DA LDA 213E (WORD) / AND #$1000: only STAT78 bit 4 (213F) remains, 1 = PAL
// (Book I PDF 137, 2-27-23). The European ROM runs on a PAL console; with the
// 50/60 Hz switch at 60 Hz the PPU runs NTSC timing and the bit is 0
// (frames.pal, src/constants/video-standard.mjs). The other bits (version,
// field, latch, time over) are dead afterwards.
const PAL_STATUS_PC = 0x81d7da,
  PAL_STATUS_WORD = STAT78_PAL << BYTE_BITS;
// 81:EEC2 LDA 4212 / BMI EEC2 (EEBB with the frame interrupt cleared in the mask):
// without an NMI the lag-free model has no frame position; the CPU work is
// timeless, so it reads outside VBlank (Book I PDF 146, 2-28-7: bit 7
// V-blank, bit 6 H-blank, bit 0 pad read only in VBlank). The byte stays in the
// caller's A; at the reached caller 81:D737, EB7B (LDA $30) overwrites it.
const VBLANK_POLL_PC = 0x81eec2;
// The A9E1 VRAM prefetch at 81:AA8E.
const VRAM_PREFETCH_PC = 0x81aa8e;
// The text mask transfer of the original uses DMA channel 5.
const TEXT_DMA_CHANNEL_BIT = 1 << 5;

// Devices with lag-free frames: each native or main loop call receives an
// empty observation set whose interrupt channel is the shared source.
// Writes also go to an optional device (for example PpuBus).
// With apu (src/platform/audio/apu.mjs) the native audio unit answers 2140-2143; its
// time is driven by LagFreeFrames (one frame per NMI).
export function isApuPort(address) {
  const offset = address & WORD_MASK;
  return inSystemArea(address) && offset >= APUIO0 && offset <= APUIO3;
}
export class LiveDevices {
  // counter(port, pc) returns the counter byte for the random routine (default counterBytes()).
  constructor(frames, { bus = null, counter = counterBytes(), apu = null, frameJobs = null } = {}) {
    if (
      !(frames instanceof LagFreeFrames) ||
      typeof counter !== 'function' ||
      (frameJobs !== null && typeof frameJobs !== 'function')
    )
      throw new VmFault('frame_devices_required');
    this.frames = frames;
    this.bus = bus;
    this.counter = counter;
    this.counterReads = 0;
    this.apu = apu;
    this.set = Object.freeze({
      io: EMPTY,
      wait: EMPTY,
      input: EMPTY,
      interrupts: frames,
      ...(frameJobs ? { frameJobs } : {}),
    });
    this.calls = 0;
  }
  peek(target) {
    return { ...this.set, target };
  }
  take(target) {
    this.calls++;
    return this.peek(target);
  }
  // With a PPU bus: the multiplication result 2134-2136 (Book I PDF 134) and
  // the A9E1 VRAM prefetch at 81:AA8E come from the PPU model, not from time.
  read(address, width, pc) {
    const offset = address & WORD_MASK,
      bus = this.bus;
    if (this.apu && isApuPort(address) && offset + width <= APUIO3 + 1) {
      let value = 0;
      for (let n = 0; n < width; n++)
        value |= this.apu.cpuRead(offset - APUIO0 + n) << (BYTE_BITS * n);
      return value;
    }
    if (inSystemArea(address) && width === 1) {
      // C566 LDA 2137 is dead: LDA C58D,Y at C569 replaces A and N/Z.
      if (offset === SLHV && pc === DEAD_LATCH_PC) return 0;
      if (COUNTER_READS.get(pc) === offset) {
        const value = this.counter(offset, pc);
        if (!Number.isInteger(value) || value < 0 || value > BYTE_MASK)
          throw new VmFault('frame_counter_byte_required', address, { pc, value });
        this.counterReads++;
        return value;
      }
    }
    if (offset === STAT77 && width === 2 && pc === PAL_STATUS_PC && inSystemArea(address))
      return this.frames.pal ? PAL_STATUS_WORD : 0;
    if (
      offset === HVBJOY &&
      width === 1 &&
      pc === VBLANK_POLL_PC &&
      inSystemArea(address) &&
      !this.frames.inNmi
    ) {
      if (this.frames.interruptMask === undefined || this.frames.interruptMask & FRAME_INTERRUPT)
        throw new VmFault('frame_vblank_poll_with_nmi', address, { pc });
      return 0;
    }
    if (bus && inSystemArea(address)) {
      if (offset >= MPYL && offset + width <= MPYH + 1) {
        let value = 0;
        for (let n = 0; n < width; n++) value |= bus.readProduct(offset + n) << (BYTE_BITS * n);
        return value;
      }
      if (offset === RDVRAMH && width === 1 && pc === VRAM_PREFETCH_PC) return bus.readVram(offset);
    }
    return nmiRead(this.frames, address, width, pc);
  }
  write(pc, address, value, width) {
    // Without a PPU, the channel-5 text mask transfer would silently miss WRAM.
    if (!this.bus && inSystemArea(address))
      for (let n = 0; n < width; n++)
        if (
          ((address + n) & WORD_MASK) === MDMAEN &&
          (value >>> (BYTE_BITS * n)) & TEXT_DMA_CHANNEL_BIT
        )
          throw new VmFault('frame_text_dma_device_required', address, { pc });
    const frames = this.frames;
    frames.interruptMask = interruptMaskAfterWrite(frames.interruptMask, address, value, width);
    if (this.apu && isApuPort(address))
      this.apu.cpuWrite((address & WORD_MASK) - APUIO0, value, width);
    this.bus?.write(pc, address, value, width);
  }
}
