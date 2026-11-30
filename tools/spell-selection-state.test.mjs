import test from 'node:test';
import assert from 'node:assert/strict';
import { spellSelectionState } from '../src/state/spell-selection.mjs';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { savedGameState } from '../src/state/saved-game.mjs';
import { jakeState } from '../src/state/jake.mjs';
import { memberRecordAddress } from '../src/content/runners.mjs';

for (const failure of ['bank', 'level', null])
  test(`cast publication retains ordered partial writes (${failure})`, () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present),
      state = spellSelectionState(mem),
      saved = savedGameState(mem),
      pointer = (memberRecordAddress(mem, 0) + 13) & 0xffff;
    saved.set('combat', 'spellLevelPointer', 0, pointer);
    jakeState(mem).spells.heal = 2;
    mem.write16Bank0(0xa4, 0xabcd);
    mem.write16Bank0(0, 0x9876);
    const write = mem.write16Bank0.bind(mem);
    mem.write16Bank0 = (at, value) => {
      if (at === 0xa4 && failure === 'bank') throw new Error('bank');
      write(at, value);
      if (at === 0xa4) {
        jakeState(mem).spells.heal = 7;
        if (failure === 'level') throw new Error('level');
      }
    };
    if (failure) assert.throws(() => state.prepareCast(), new RegExp(failure));
    else state.prepareCast();
    assert.equal(mem.read16Bank0(0xa2), pointer);
    assert.equal(mem.read16Bank0(0xa4), failure === 'bank' ? 0xabcd : 0x7e);
    assert.equal(mem.read16Bank0(0), failure ? 0x9876 : 7);
  });
