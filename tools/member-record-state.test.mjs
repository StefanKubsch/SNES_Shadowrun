import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { memberRecordState } from '../src/state/member-record.mjs';
import { memberRecordAddress } from '../src/content/runners.mjs';
import { runnerState } from '../src/state/runners.mjs';
import { SPELL_NAMES } from '../src/state/jake.mjs';
import { WORD_MASK } from '../src/constants/bits.mjs';

test('member records read named spells and address the record skills', () => {
  const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present),
    state = memberRecordState(mem);
  runnerState(mem, 0).stats.spells[SPELL_NAMES[1]] = 9;
  assert.equal(state.spellLevel(0, 1), 9);
  const skills = (memberRecordAddress(mem, 0) + 6) & WORD_MASK;
  assert.equal(state.skillsPointer(0), skills);
  assert.equal(state.spellAddress(0, 1), skills + 6 + 1);
  assert.equal(memberRecordState(mem), state);
});
