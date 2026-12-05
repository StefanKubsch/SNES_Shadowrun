import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { memberMenuContent, statusMenuTextId } from '../src/content/member-menus.mjs';
import { textOfNumber, spellNameText, spellWidthText } from '../src/content/texts.mjs';
import { noticeText, noticeEffectSound } from '../src/content/notices.mjs';

test('member menus, text identities and notice content read loaded tables directly', () => {
  const raw = new VmMemory(cartridge.rom, undefined, null, cartridge.present),
    mem = {
      gameContent: structuredClone(cartridge.gameContent),
      read8() {
        throw Error('address read');
      },
      read16() {
        throw Error('address read');
      },
    },
    actual = memberMenuContent(mem),
    expected = memberMenuContent(raw);
  for (const field of ['karmaCategories', 'karma', 'spells', 'skills', 'attributes'])
    assert.deepEqual(actual[field], expected[field]);
  for (let spell = 0; spell < 6; spell++)
    for (let level = 1; level <= 6; level++)
      assert.equal(actual.spellLevelName(spell, level), expected.spellLevelName(spell, level));
  const count = mem.gameContent.tables.find((table) => table.name === 'text_numbers').values.length;
  for (let number = 0; number < count; number++)
    for (const query of [textOfNumber, spellNameText, spellWidthText, noticeText])
      assert.equal(query(mem, number), query(raw, number), `${query.name} ${number}`);
  for (let row = 0; row < 8; row++)
    assert.equal(statusMenuTextId(mem, row), statusMenuTextId(raw, row));
  for (let index = 0; index < 3; index++)
    assert.equal(noticeEffectSound(mem, index), noticeEffectSound(raw, index));
});

test('edited text, sound and menu table values are authoritative without an address image', () => {
  const mem = { gameContent: structuredClone(cartridge.gameContent) },
    table = (name) => mem.gameContent.tables.find((entry) => entry.name === name).values;
  table('text_numbers')[0] = '9D:8001';
  table('status_menu_items')[0] = '9E:8002';
  table('upkeep_sound_args')[0] = 123;
  table('karma_attribute_limits')[0] = 42;
  assert.equal(textOfNumber(mem, 0), 1);
  assert.equal(statusMenuTextId(mem, 0), 0x8002);
  assert.equal(noticeEffectSound(mem, 0), 123);
  assert.equal(memberMenuContent(mem).karma.attributes.upgrades[0].limit, 42);
});
