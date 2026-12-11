// Immutable member-menu definitions prepared from validated numeric tables; texts hold
// text references (reference maps an original text id).
import { NATIVE_TEXT } from './native-texts.mjs';
import { SKILL_NAMES, SPELL_NAMES } from '../state/jake.mjs';

export function prepareMemberMenus(records, reference) {
  const table = (name) => records.get(name),
    texts = (name) => table(name).map(reference),
    fields = ['charisma', 'strength', 'magic', 'body'];
  const upgrades = (group, fields) =>
    fields.map((field, index) => ({
      field,
      text: texts('karma_' + group + '_names')[index],
      limit: table('karma_' + group + '_limits')[index],
    }));
  return {
    karmaCategories: texts('karma_menu_items').filter(Boolean),
    karma: {
      attributes: {
        text: NATIVE_TEXT.attributes,
        upgrades: upgrades('attribute', ['body', 'magic', 'strength', 'charisma']),
      },
      skills: {
        text: NATIVE_TEXT.skills,
        upgrades: upgrades('skill', [
          'skills.firearms',
          'skills.computer',
          'skills.leadership',
          'skills.negotiation',
        ]),
      },
      spells: {
        text: NATIVE_TEXT.spells,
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
      name: texts('spell_names')[index],
      script: table('spell_scripts_a')[index],
      leaderScript: table('spell_scripts_b')[index],
    })),
    skills: SKILL_NAMES.map((field, index) => ({
      field,
      text: texts('skill_names')[index],
    })),
    attributes: fields
      .map((field, index) => ({
        field,
        row: table('status_attribute_rows')[index],
        text: texts('status_attribute_names')[index],
      }))
      .reverse(),
  };
}
