import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { tableEntries, decodeOnce } from '../src/data/named-tables.mjs';
import { formationSpacing } from '../src/content/formation.mjs';
import { selectionStep } from '../src/content/room-facing.mjs';
import { padDirection, playerWalkStep, targetWalkStep } from '../src/content/movement.mjs';

const decoded = () => ({
  rom: cartridge.rom,
  gameContent: structuredClone(cartridge.gameContent),
  read8() {
    throw Error('address read');
  },
  read16() {
    throw Error('word boundary');
  },
});
test('all named numeric tables and movement directions match without cartridge reads', () => {
  const raw = new VmMemory(cartridge.rom, undefined, null, cartridge.present),
    mem = decoded();
  for (const table of mem.gameContent.tables)
    assert.deepEqual(tableEntries(mem, table.name), tableEntries(raw, table.name), table.name);
  for (let index = 0; index < 16; index++)
    assert.equal(padDirection(mem, index), padDirection(raw, index));
  for (let direction = 0; direction < 9; direction++)
    for (const axis of ['x', 'y'])
      assert.equal(
        playerWalkStep(mem, direction * 2, axis),
        playerWalkStep(raw, direction * 2, axis),
      );
  for (let direction = 0; direction < 8; direction++) {
    for (const alternate of [false, true])
      assert.deepEqual(
        targetWalkStep(mem, direction, alternate),
        targetWalkStep(raw, direction, alternate),
      );
    const actual = selectionStep(mem, direction),
      expected = selectionStep(raw, direction);
    assert.equal(actual.x, expected.x);
    assert.equal(actual.y, expected.y);
  }
  for (let member = 0; member < 4; member++)
    assert.equal(formationSpacing(mem, member), formationSpacing(raw, member));
  assert.throws(() => playerWalkStep(mem, 1, 'x'), /word boundary/);
  assert.throws(() => formationSpacing(mem, 0xffff), /word boundary/);
});

test('table caches separate decoded sources sharing one image and retain font overrides', () => {
  const first = decoded(),
    second = decoded();
  second.gameContent.tables.find((table) => table.name === 'walk_step_x').values[0] = -7;
  const query = (mem) =>
    decodeOnce(mem, 'test_walk', (image) => tableEntries(image, 'walk_step_x'));
  assert.notDeepEqual(query(first), query(second));
  assert.equal(playerWalkStep(second, 0, 'x'), 0xfff9);
  const original = tableEntries(first, 'glyph_widths');
  first.languageData = { glyphs: [{ code: 65, width: 3 }] };
  assert.equal(tableEntries(first, 'glyph_widths')[65], 3);
  first.languageData = null;
  assert.deepEqual(tableEntries(first, 'glyph_widths'), original);
});
