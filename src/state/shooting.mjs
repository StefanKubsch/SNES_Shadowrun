// Shot parameters, bonuses and facing workspace share the hit caller state.
// The record bank overlaps the close and unarmed bonuses; write order matters.
import { hitState } from './hits.mjs';
import { gloveState } from './glove.mjs';
import { workspaceMemory, scratchWord } from './workspace.mjs';
import { OBJECT_WORK_FIELDS, objectWork } from './object-work.mjs';
import { stateField } from './named-fields.mjs';
import { scratchSlotFields } from './scratch-slots.mjs';
// Caller arguments and parameters on the object work words; closeBonus and record
// name the same word. The record bank word straddles into the unarmed bonus slot.
const WORK_FIELDS = {
  actorArgument: 'kind',
  targetArgument: 'x',
  bonusArgument: 'y',
  kindArgument: 'height',
  damageArgument: 'script',
  penaltyArgument: 'directionsBank',
  closeBonus: 'negativeY',
  kind: 'blastCentre',
  damage: 'blastDamage',
  penalty: 'negativeX',
  record: 'negativeY',
};
const SLOT_FIELDS = {
  unarmedBonus: 0xae,
  rangedBonus: 0xb1,
  minusX: 0xc0,
  minusY: 0xc3,
  offsetX: 0xba,
  offsetY: 0xbd,
};
const RECORD_BANK = 0xad;
const states = new WeakMap();
export function shootingState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const raw = workspaceMemory(mem.wram);
  state = Object.defineProperties(
    { hit: hitState(mem), glove: gloveState(mem) },
    {
      ...Object.fromEntries(
        Object.entries(WORK_FIELDS).map(([name, field]) => [
          name,
          stateField(raw, OBJECT_WORK_FIELDS, objectWork, field),
        ]),
      ),
      ...scratchSlotFields(raw, SLOT_FIELDS),
      recordBank: scratchWord(raw, RECORD_BANK),
    },
  );
  states.set(mem, state);
  return state;
}
