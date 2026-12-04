import test from 'node:test';
import assert from 'node:assert/strict';
import { spellSelectionState } from '../src/state/spell-selection.mjs';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { savedGameState } from '../src/state/saved-game.mjs';
import { jakeState } from '../src/state/jake.mjs';
import { memberRecordAddress } from '../src/content/runners.mjs';
import { detachObjectWork } from '../src/state/object-work.mjs';
import { detachScratchSlots } from '../src/state/scratch-slots.mjs';

test('cast publication writes the long level reference and the level by owner', () => {
  const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present),
    state = spellSelectionState(mem),
    saved = savedGameState(mem),
    pointer = (memberRecordAddress(mem, 0) + 13) & 0xffff;
  saved.set('combat', 'spellLevelPointer', 0, pointer);
  jakeState(mem).spells.heal = 7;
  mem.write16Bank0(0xa4, 0xabcd);
  mem.write16Bank0(0, 0x9876);
  const work = detachObjectWork(mem.wram),
    slots = detachScratchSlots(mem.wram);
  state.prepareCast();
  // A2: the blast centre word; A4: the slot tail and the blast damage's low byte.
  assert.equal(work.blastCentre[0], pointer);
  assert.equal(slots.tailsA4[0], 0x7e);
  assert.equal(work.blastDamage[0] & 0xff, 0);
  assert.equal(work.kind[0], 7);
  assert.equal(mem.read16Bank0(0xa2), pointer);
  assert.equal(mem.read16Bank0(0xa4), 0x7e);
  assert.equal(mem.read16Bank0(0), 7);
});
