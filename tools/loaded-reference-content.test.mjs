// Small product references that read loaded records instead of the cartridge image:
// the state bar value, menu list texts and sound effect words (docs/READABLE-GAME.md,
// phase 4 step 427).
import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge, cartridgeMemory } from './cartridge-harness.mjs';
import { actorRecordReference } from '../src/content/actors.mjs';
import { tableOrMemoryByte } from '../src/data/named-tables.mjs';
import { LOOKUP_TABLES } from '../src/data/tables.mjs';

const stateBarValueOffset = (mem) => actorRecordReference(mem, 318 * 7);

const loadedOnly = (gameContent = cartridge.gameContent) => {
  const mem = cartridgeMemory();
  mem.gameContent = gameContent;
  mem.read8 = (at) => assert.fail(`image read ${at.toString(16)}`);
  return mem;
};
const raw = () => {
  const mem = cartridgeMemory();
  mem.gameContent = null;
  return mem;
};

test('the state bar value offset is the loaded record reference of actor 318', () => {
  assert.equal(stateBarValueOffset(loadedOnly()), raw().read16(0x8db8d2));
  const content = structuredClone(cartridge.gameContent);
  content.actors[318] = { ...content.actors[318], record: 0x1234 };
  assert.equal(stateBarValueOffset(loadedOnly(content)), 0x1234);
});

test('menu item texts and sound effect words read their loaded tables', () => {
  const mem = loadedOnly(),
    original = raw();
  for (const name of [
    'status_menu_items',
    'modal_menu_items',
    'save_menu_items',
    'main_menu_items',
    'sound_effects',
  ]) {
    const { address, length } = LOOKUP_TABLES.find((table) => table.name === name);
    for (let at = address; at < address + length; at++)
      assert.equal(tableOrMemoryByte(mem, at), original.read8(at), name);
  }
});

test('bytes outside every table keep their live read', () => {
  const reads = [],
    mem = { gameContent: cartridge.gameContent, read8: (at) => (reads.push(at), 7) };
  assert.equal(tableOrMemoryByte(mem, 0x7e2000), 7);
  assert.equal(tableOrMemoryByte(mem, 0x81d694), 7);
  assert.deepEqual(reads, [0x7e2000, 0x81d694]);
});
