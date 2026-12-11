// The saved selected spell name of a new game, "none": an original text id, as .srm files
// keep it (the printer encodes it, step 478).
export const TEXT_NONE = 0x712e;
// E9C5 rows of the status window and their value column; dermal armour adds 2.
export const STATUS_LAYOUT = Object.freeze({
  valueColumn: 0x0a,
  spellRow: 0x14,
  weaponRow: 0x15,
  armourRow: 0x16,
});

// E693: the spell window 0B/0F/12 with three rows more than spells and seven visible
// rows. Spell slots count from [F9] = record + skills; the tables of src/data/tables.mjs
// are indexed by 2 slot (level names by 12 (level - 1) + 2 slot).
export const SPELL_WINDOW = Object.freeze({
  left: 0x0b,
  top: 0x0f,
  columns: 0x12,
  extraRows: 3,
  visibleRows: 7,
});

export const SPELL_NAMES = 0xe828;
