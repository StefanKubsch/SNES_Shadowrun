// The front end's phase words: an owner of their own. The prologue, the title and the
// cutscenes never run together and time-share six words, which the original keeps in
// direct page 14 to 1F; in play those bytes are scratch slots and object-work
// arguments of other services. The words at 1A and 1E lie on bytes the scratch probe
// proved free of frame state (STATE_SCRATCH), so the phases keep them here, apart from
// the services of play. The words at 14, 16, 18 and 1C touch bytes that keep frame
// state (step 281) and stay shared with the owners of those bytes, as in the original.
// Names of different phases that share a word keep that alias (the cutscene position
// is the prologue delay and the title speed).
//
// The own words are created on a store's first access from the bytes there, so a phase
// that reads a word before writing it sees what the original would read.
import { readStateByte } from './objects.mjs';
import { joinedWord, ownedByte, ownedField } from './named-fields.mjs';
import { objectWork } from './object-work.mjs';
import { scratchSlots } from './scratch-slots.mjs';
import { BYTE_BITS, BYTE_MASK } from '../constants/bits.mjs';

// The original direct page address of the first word; words follow every two bytes.
const FIRST_WORD = 0x14,
  WORDS = 6;
const word = (at) => (at - FIRST_WORD) / 2;
const PROLOGUE = Object.freeze({
    // Prologue scroll: text offset of the next line, frames until the next scroll
    // line, and the scroll position.
    read: word(0x18),
    delay: word(0x1c),
    scroll: word(0x1e),
  }),
  // Title scroll of 81:D694 (NMI 81:D93E pans until position reaches 0401, then
  // 81:DCAC scrolls vertically): position, speed, and the fraction of the position
  // (pan) or the target speed (vertical scroll); upload indexes the table 81:DD8B.
  TITLE = Object.freeze({
    upload: word(0x18),
    speedTarget: word(0x1a),
    speed: word(0x1c),
    position: word(0x1e),
  }),
  // Cutscenes of 81:CDF8, CF72 and D479: BG1 vertical scroll, BG2 speed with its step
  // and target and fixed-point position, and the scene/mirror word.
  CUTSCENE = Object.freeze({
    scrollY: word(0x14),
    speed: word(0x16),
    speedStep: word(0x18),
    speedTarget: word(0x1a),
    position: word(0x1c),
    scene: word(0x1e),
  });
// Each phase's names, as indexes into the shared words.
export const FRONTEND_PHASE_WORDS = Object.freeze({
  prologue: PROLOGUE,
  title: TITLE,
  cutscene: CUTSCENE,
});

const stores = new WeakMap();
export function frontendPhaseTable(wram) {
  let words = stores.get(wram);
  if (!words) {
    words = new Uint16Array(WORDS);
    for (let index = 0; index < WORDS; index++) {
      const at = FIRST_WORD + 2 * index;
      words[index] = readStateByte(wram, at) | (readStateByte(wram, at + 1) << BYTE_BITS);
    }
    stores.set(wram, words);
  }
  return words;
}

// The shared words by index: the object work tile count (14), the slot tail at 16 with
// the slot change's low byte, the slot change's high byte with the slot tail at 19, and
// the slot tail at 1C with the low byte of the scratch slot at 1D.
const SHARED_WORDS = Object.freeze({
  [word(0x14)]: (wram) => ownedField(wram, objectWork, 'tileCount'),
  [word(0x16)]: (wram) =>
    joinedWord(
      ownedField(wram, scratchSlots, 'tail16'),
      ownedByte(wram, objectWork, 'slotChange', 0, 0),
    ),
  [word(0x18)]: (wram) =>
    joinedWord(
      ownedByte(wram, objectWork, 'slotChange', 0, 1),
      ownedField(wram, scratchSlots, 'tails19', 0),
    ),
  [word(0x1c)]: (wram) =>
    joinedWord(
      ownedField(wram, scratchSlots, 'tails19', 1),
      ownedByte(wram, scratchSlots, 'run1a', 1, 0),
    ),
});
// The word at an index as a property descriptor: shared or own.
function phaseWord(wram, index) {
  if (Object.hasOwn(SHARED_WORDS, index)) return SHARED_WORDS[index](wram);
  return {
    enumerable: true,
    get: () => frontendPhaseTable(wram)[index],
    set(value) {
      frontendPhaseTable(wram)[index] = value;
    },
  };
}

// The named words of one phase as property descriptors.
export function frontendPhaseWords(wram, phase) {
  return Object.fromEntries(
    Object.entries(FRONTEND_PHASE_WORDS[phase]).map(([name, index]) => [
      name,
      phaseWord(wram, index),
    ]),
  );
}
// One byte (0 low, 1 high) of a named phase word as a property descriptor.
export function frontendPhaseByte(wram, phase, name, byte) {
  const word = phaseWord(wram, FRONTEND_PHASE_WORDS[phase][name]),
    shift = byte * BYTE_BITS,
    mask = BYTE_MASK << shift;
  return {
    enumerable: true,
    get: () => (word.get() >>> shift) & BYTE_MASK,
    set: (value) => word.set((word.get() & ~mask) | ((value & BYTE_MASK) << shift)),
  };
}
