import test from 'node:test';
import assert from 'node:assert/strict';
import { hitObject } from '../src/game/object-hit.mjs';
import { objectCreationState } from '../src/state/object-creation.mjs';
import { OBJECT_LAST_SLOT as LAST_CREATION_SLOT } from '../src/data/wram.mjs';
import { DAMAGE_FLAGS } from '../src/state/hits.mjs';
import { detachObjectWork } from '../src/state/object-work.mjs';
import { detachObjectStorage, setObjectWord, objectWord } from '../src/state/objects.mjs';
import { IMPACT_KIND, IMPACT_SCRIPT } from '../src/data/native-object-hit.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { cartridge } from './cartridge-harness.mjs';

for (const fails of [false, true])
  test(`impact observes facing after preparation and before allocation (failure=${fails})`, () => {
    const mem = new VmMemory(cartridge.rom, undefined, null),
      state = objectCreationState(mem.wram);
    detachObjectStorage(mem.wram);
    detachObjectWork(mem.wram);
    for (const [field, value] of Object.entries({
      flags: DAMAGE_FLAGS.damageable,
      x: 40,
      y: 80,
      height: 12,
      boxHeight: 2,
    }))
      setObjectWord(mem, field, 4, value);
    setObjectWord(mem, 'kind', LAST_CREATION_SLOT, 0xffff);
    state.drawIndex = 0xfffe;
    const failure = new Error('facing unavailable'),
      read = mem.read16.bind(mem);
    let observed = false,
      appended = false;
    mem.read16 = (at) => {
      if (at !== 0x808840) return read(at);
      assert.equal(state.kind, IMPACT_KIND);
      assert.equal(state.script, IMPACT_SCRIPT);
      assert.equal(objectWord(mem, 'kind', LAST_CREATION_SLOT), 0xffff);
      assert.equal(state.drawIndex, 0xfffe);
      observed = true;
      if (fails) throw failure;
      return 0x3456;
    };
    const a = {
      mem,
      dataBank: 0x80,
      tasks: {
        append(script) {
          assert.equal(observed, true);
          assert.equal(script, IMPACT_SCRIPT);
          appended = true;
          state.kind = 6;
          return 2;
        },
      },
    };
    const sequence = hitObject({ a }, [], undefined, 5, 4, 2);
    // Isolate the impact callback at the second yielded service boundary.
    sequence.next();
    const impact = sequence.next().value;
    if (fails) {
      assert.throws(impact, (error) => error === failure);
      assert.equal(appended, false);
      assert.equal(state.kind, IMPACT_KIND);
      assert.equal(objectWord(mem, 'kind', LAST_CREATION_SLOT), 0xffff);
    } else {
      impact();
      assert.equal(appended, true);
      assert.equal(objectWord(mem, 'kind', LAST_CREATION_SLOT), IMPACT_KIND);
      assert.equal(objectWord(mem, 'armour', 6), 0x3456);
      assert.equal(objectWord(mem, 'armour', LAST_CREATION_SLOT), 0);
    }
    sequence.return();
  });

test('impact creation uses edited signed offsets and a zero facing kind without table reads', () => {
  const mem = new VmMemory(cartridge.rom, undefined, null),
    state = objectCreationState(mem.wram);
  mem.gameContent = structuredClone(cartridge.gameContent);
  mem.gameContent.tables.find((t) => t.name === 'hit_offsets').values[0] = 0xfffd;
  mem.gameContent.tables.find((t) => t.name === 'hit_kinds').values[0] = 0;
  for (const [name, value] of Object.entries({
    flags: DAMAGE_FLAGS.damageable,
    x: 40,
    y: 80,
    height: 12,
    boxHeight: 2,
  }))
    setObjectWord(mem, name, 4, value);
  setObjectWord(mem, 'kind', LAST_CREATION_SLOT, 0xffff);
  state.drawIndex = 0xfffe;
  const read16 = mem.read16.bind(mem);
  mem.read16 = (at) => {
    assert.ok(at < 0x808840 || at >= 0x808860, 'impact table read');
    return read16(at);
  };
  const a = { mem, dataBank: 0x80, tasks: { append: () => 2 } },
    sequence = hitObject({ a }, [], undefined, 5, 4, 2);
  sequence.next();
  sequence.next().value();
  assert.equal(objectWord(mem, 'x', LAST_CREATION_SLOT), 7 * 4);
  assert.equal(objectWord(mem, 'y', LAST_CREATION_SLOT), 17 * 4);
  assert.equal(objectWord(mem, 'armour', LAST_CREATION_SLOT), 0);
  sequence.return();
});
