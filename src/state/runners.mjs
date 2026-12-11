import { jakeState } from './jake.mjs';
import { runnerContent } from '../content/runners.mjs';
// Mutable runner resources and equipment, shared with scripts and saved games.
// Records are cached per game. The thirteen regular runners use the combat owner's
// rows; the equipment search also reads one row past them (see PAST_ROW).
import { COMBAT_FIELDS, combatState } from './combat.mjs';
import { RUNNERS } from '../data/runners.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { BYTE_BITS, BYTE_MASK } from '../constants/bits.mjs';

// The take-off search starts at row thirteen (src/game/runner-equipment.mjs), one row
// past the table. That row lies on the magic points of runners 0 to 7: its byte n is
// magic point byte n, so its fields read and write those bytes.
const PAST_ROW = RUNNERS,
  ROW_BYTE = Object.freeze({
    armour: 0,
    armourRating: 2,
    weapon: 3,
    weaponKind: 5,
    weaponDamage: 6,
    weaponRange: 7,
  });
const ownedRowField = (mem, name, index) => ({
  enumerable: true,
  get: () => combatState(mem.wram)[name][index],
  set(value) {
    combatState(mem.wram)[name][index] = value;
  },
});
function pastRowField(mem, name) {
  const at = ROW_BYTE[name],
    word = COMBAT_FIELDS[name].bytes === 2,
    magic = () => combatState(mem.wram).magic;
  return {
    enumerable: true,
    get: () => magic()[at] | (word ? magic()[at + 1] << BYTE_BITS : 0),
    set(value) {
      magic()[at] = value & BYTE_MASK;
      if (word) magic()[at + 1] = value >>> BYTE_BITS;
    },
  };
}
const stoppedField = (index) => ({
  enumerable: true,
  get: () => taskStop('runner_row_open', { index }),
  set: () => taskStop('runner_row_open', { index }),
});

const states = new WeakMap();
export function runnerState(mem, index) {
  let records = states.get(mem);
  if (!records) states.set(mem, (records = new Map()));
  let record = records.get(index);
  if (record) return record;
  const regular = Number.isInteger(index) && index >= 0 && index < RUNNERS;
  if (!regular && index !== PAST_ROW) taskStop('runner_row_open', { index });
  const field = (name) => (regular ? ownedRowField(mem, name, index) : pastRowField(mem, name));
  record = Object.defineProperties(
    {
      armour: Object.defineProperties(
        {},
        {
          object: field('armour'),
          rating: field('armourRating'),
        },
      ),
      weapon: Object.defineProperties(
        {},
        {
          object: field('weapon'),
          kind: field('weaponKind'),
          damage: field('weaponDamage'),
          range: field('weaponRange'),
        },
      ),
    },
    { magicPoints: regular ? ownedRowField(mem, 'magic', index) : stoppedField(index) },
  );
  Object.defineProperty(record, 'stats', {
    enumerable: true,
    get: () => (index === 0 ? jakeState(mem) : runnerContent(mem)[index]?.stats),
  });
  records.set(index, record);
  return record;
}
