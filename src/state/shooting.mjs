// Shot parameters, bonuses and facing workspace share the hit caller state.
// The record bank overlaps the close and unarmed bonuses; write order matters.
import { workspaceByte } from './workspace-words.mjs';
import { windowsText } from './windows-text.mjs';
import { hitState } from './hits.mjs';
import { gloveState } from './glove.mjs';
import { objectWork } from './object-work.mjs';
import { ownedField, ownedByte, joinedWord } from './named-fields.mjs';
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
  state = Object.defineProperties(
    { hit: hitState(mem.wram), glove: gloveState(mem.wram) },
    {
      ...Object.fromEntries(
        Object.entries(WORK_FIELDS).map(([name, field]) => [
          name,
          ownedField(mem.wram, objectWork, field),
        ]),
      ),
      ...scratchSlotFields(mem.wram, SLOT_FIELDS),
      // The unarmed bonus is the text style's storage (windows-text.mjs); the record
      // bank word joins the scratch byte at AD with its low byte.
      unarmedBonus: ownedField(mem.wram, windowsText, 'textStyle'),
      recordBank: joinedWord(
        workspaceByte(mem.wram, RECORD_BANK),
        ownedByte(mem.wram, windowsText, 'textStyle', 0, 0),
      ),
    },
  );
  states.set(mem, state);
  return state;
}
