import { WORD_MASK } from '../constants/bits.mjs';
import { SKILL_NAMES, SPELL_NAMES } from '../state/jake.mjs';
// Labels and rows of member menus, decoded once per game's content.
import { tableEntries, tableWord } from '../data/named-tables.mjs';
import { textPointerWord } from '../data/rom-bytes.mjs';
const UPGRADE_TEXTS = { attributes: 0x7490, skills: 0x70bb, spells: 0x709d },
  SPELL_LEVEL_BYTES = 12;
const cache = new WeakMap();
export const textId = (label) => {
  if (!label) return 0;
  if (typeof label === 'number') return label;
  const [bank, offset] = label.split(':');
  return textPointerWord(bank, offset);
};
export function memberMenuContent(mem) {
  let content = cache.get(mem);
  if (!content) {
    const tables = {},
      table = (name) => (tables[name] ??= tableEntries(mem, name)),
      fields = ['charisma', 'strength', 'magic', 'body'],
      levelNames = table('spell_level_names');
    const upgrades = (group, fields) =>
      fields.map((field, index) => ({
        field,
        text: textId(table('karma_' + group + '_names')[index]),
        limit: table('karma_' + group + '_limits')[index],
      }));
    content = {
      karmaCategories: table('karma_menu_items').filter(Boolean).map(textId),
      karma: {
        attributes: {
          text: UPGRADE_TEXTS.attributes,
          upgrades: upgrades('attribute', ['body', 'magic', 'strength', 'charisma']),
        },
        skills: {
          text: UPGRADE_TEXTS.skills,
          upgrades: upgrades('skill', [
            'skills.firearms',
            'skills.computer',
            'skills.leadership',
            'skills.negotiation',
          ]),
        },
        spells: {
          text: UPGRADE_TEXTS.spells,
          upgrades: upgrades('spell', [
            'spells.powerball',
            'spells.invisibility',
            'spells.summonSpirit',
            'spells.freeze',
            'spells.heal',
            'spells.armour',
          ]),
        },
      },
      spells: SPELL_NAMES.map((field, index) => ({
        field,
        name: textId(table('spell_names')[index]),
        script: table('spell_scripts_a')[index],
        leaderScript: table('spell_scripts_b')[index],
      })),
      spellLevelName(index, level, carry = 0) {
        const offset = (((level - 1) * SPELL_LEVEL_BYTES) & WORD_MASK) + index * 2 + carry;
        if (!(offset & 1) && offset >= 0 && offset / 2 < levelNames.length)
          return levelNames[offset / 2];
        return tableWord(mem, 'spell_level_names', offset);
      },
      skills: SKILL_NAMES.map((field, index) => ({
        field,
        text: textId(table('skill_names')[index]),
      })),
      attributes: fields
        .map((field, index) => ({
          field,
          row: table('status_attribute_rows')[index],
          text: textId(table('status_attribute_names')[index]),
        }))
        .reverse(),
    };
    cache.set(mem, content);
  }
  return content;
}

// Status row queries preserve the original word width for exceptional indices.
export const statusMenuTextId = (mem, row) => tableWord(mem, 'status_menu_items', row * 2);
