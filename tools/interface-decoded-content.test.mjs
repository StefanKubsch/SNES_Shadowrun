import test from 'node:test';
import { textId, textReference } from '../src/content/texts.mjs';
import assert from 'node:assert/strict';
import { cartridge, readAsset } from './cartridge-harness.mjs';
import { loadCartridge } from '../src/data/cartridge.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { readNumericTables } from './read-tables.mjs';
import {
  memberMenuContent,
  statusMenuTextId,
  spellLevelName,
} from '../src/content/member-menus.mjs';
import { textOfNumber, spellNameText, spellWidthText } from '../src/content/texts.mjs';
import { noticeText, noticeEffectSound } from '../src/content/notices.mjs';

test('member menus, text identities and notice content read loaded tables directly', () => {
  const raw = new VmMemory(cartridge.rom, undefined, null),
    mem = {
      gameContent: structuredClone(cartridge.gameContent),
      read8() {
        throw Error('address read');
      },
      read16() {
        throw Error('address read');
      },
    };
  raw.gameContent = { tables: readNumericTables((address) => raw.read8(address)) };
  const actual = memberMenuContent(mem),
    table = (name) => raw.gameContent.tables.find((row) => row.name === name).values,
    // Step 478: menu texts are text references.
    texts = (name) => table(name).map((id) => textReference(mem, id));
  assert.equal(actual, mem.gameContent.memberMenus);
  assert.deepEqual(actual.karmaCategories, texts('karma_menu_items').filter(Boolean));
  const fields = {
    attribute: ['body', 'magic', 'strength', 'charisma'],
    skill: ['skills.firearms', 'skills.computer', 'skills.leadership', 'skills.negotiation'],
    spell: [
      'spells.powerball',
      'spells.invisibility',
      'spells.summonSpirit',
      'spells.freeze',
      'spells.heal',
      'spells.armour',
    ],
  };
  for (const [group, names] of Object.entries(fields))
    assert.deepEqual(
      actual.karma[group + 's'].upgrades,
      names.map((field, index) => ({
        field,
        text: texts('karma_' + group + '_names')[index],
        limit: table('karma_' + group + '_limits')[index],
      })),
    );
  assert.deepEqual(
    Object.values(actual.karma).map((group) => group.text),
    [0x7490, 0x70bb, 0x709d].map((id) => textReference(mem, id)),
  );
  assert.deepEqual(
    actual.spells,
    ['powerball', 'heal', 'invisibility', 'armour', 'summonSpirit', 'freeze'].map(
      (field, index) => ({
        field,
        name: texts('spell_names')[index],
        script: table('spell_scripts_a')[index],
        leaderScript: table('spell_scripts_b')[index],
      }),
    ),
  );
  assert.deepEqual(
    actual.skills,
    ['firearms', 'unarmedCombat', 'armedCombat', 'computer', 'leadership', 'negotiation'].map(
      (field, index) => ({ field, text: texts('skill_names')[index] }),
    ),
  );
  assert.deepEqual(
    actual.attributes,
    ['charisma', 'strength', 'magic', 'body']
      .map((field, index) => ({
        field,
        row: table('status_attribute_rows')[index],
        text: texts('status_attribute_names')[index],
      }))
      .reverse(),
  );
  for (let spell = 0; spell < 6; spell++)
    for (let level = 1; level <= 6; level++)
      assert.equal(
        textId(mem, spellLevelName(mem, spell, level)),
        raw.read16(0x80e7c8 + (level - 1) * 12 + spell * 2),
      );
  const count = mem.gameContent.tables.find((table) => table.name === 'text_numbers').values.length;
  for (let number = 0; number < count; number++)
    for (const query of [textOfNumber, spellNameText, spellWidthText, noticeText])
      assert.equal(textId(mem, query(mem, number)), query(raw, number), `${query.name} ${number}`);
  for (let row = 0; row < 8; row++)
    assert.equal(textId(mem, statusMenuTextId(mem, row)), statusMenuTextId(raw, row));
  for (let index = 0; index < 3; index++)
    assert.equal(noticeEffectSound(mem, index), noticeEffectSound(raw, index));
});

test('edited text, sound and menu table values are authoritative without an address image', () => {
  const mem = { gameContent: structuredClone(cartridge.gameContent) },
    table = (name) => mem.gameContent.tables.find((entry) => entry.name === name).values;
  table('text_numbers')[0] = 1;
  table('status_menu_items')[0] = 0x8002;
  table('upkeep_sound_args')[0] = 123;
  assert.equal(textId(mem, textOfNumber(mem, 0)), 1);
  assert.equal(textId(mem, statusMenuTextId(mem, 0)), 0x8002);
  assert.equal(noticeEffectSound(mem, 0), 123);
});

test('member-menu asset edits are prepared once and survive worker cloning', async () => {
  const loaded = await loadCartridge(async (name) => {
    const bytes = await readAsset(name);
    if (name !== 'vm-tables.json') return bytes;
    const asset = JSON.parse(new TextDecoder().decode(bytes)),
      table = (name) => asset.tables.find((row) => row.name === name).values;
    table('karma_attribute_limits')[0] = 42;
    table('karma_attribute_names')[0] = '9E:8002';
    table('spell_scripts_a')[0] = 0;
    table('status_attribute_rows')[0] = 7;
    return new TextEncoder().encode(JSON.stringify(asset));
  });
  const gameContent = structuredClone(loaded.gameContent),
    mem = {
      gameContent,
      read8: () => assert.fail('image read'),
      read16: () => assert.fail('word read'),
    },
    content = memberMenuContent(mem);
  assert.equal(content, gameContent.memberMenus);
  assert.equal(memberMenuContent({ gameContent }), content);
  assert.deepEqual(content.karma.attributes.upgrades[0], {
    field: 'body',
    text: 0x8002,
    limit: 42,
  });
  assert.equal(content.spells[0].script, 0);
  assert.equal(content.attributes.at(-1).row, 7);
});
