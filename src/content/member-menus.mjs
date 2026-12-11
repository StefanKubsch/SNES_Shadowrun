// Shared member-menu definitions; exceptional text indices retain word reads. Texts are
// text references.
import { WORD_MASK } from '../constants/bits.mjs';
import { tableWord } from '../data/named-tables.mjs';
import { textReference } from './texts.mjs';
const SPELL_LEVEL_BYTES = 12;

export const memberMenuContent = (mem) => mem.gameContent.memberMenus;
export function spellLevelName(mem, index, level, carry = 0) {
  const offset = (((level - 1) * SPELL_LEVEL_BYTES) & WORD_MASK) + index * 2 + carry;
  return textReference(mem, tableWord(mem, 'spell_level_names', offset));
}

// Status row queries preserve the original word width for exceptional indices.
export const statusMenuTextId = (mem, row) =>
  textReference(mem, tableWord(mem, 'status_menu_items', row * 2));
