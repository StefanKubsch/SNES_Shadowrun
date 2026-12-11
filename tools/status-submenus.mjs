// The submenus the jump table 80:ED2E (JMP (ED2E,X) at 80:ECEA) may name, for the
// table extraction (tools/extract-tables.mjs) and the ROM map (tools/rom-map.mjs).
import { SKILLS_MENU, NOTES_MENU } from '../src/game/status-screen.mjs';
import { ITEM_ENTRIES } from '../src/game/item-menu.mjs';
import { STATUS_ENTRY } from '../src/game/member-spell-menu.mjs';

export const STATUS_SUBMENUS = Object.freeze([
  ...Object.keys(ITEM_ENTRIES).map(Number),
  STATUS_ENTRY,
  SKILLS_MENU,
  NOTES_MENU,
]);
