// Shot parameters, bonuses and facing workspace share the hit/creation adapter.
// The record bank overlaps the close and unarmed bonuses; write order matters.
import { hitState } from './hits.mjs';
import { gloveState } from './glove.mjs';
import { workspaceMemory, scratchWord } from './workspace.mjs';
const SHOT_FIELDS = {
  actorArgument: 0,
  targetArgument: 2,
  bonusArgument: 4,
  kindArgument: 6,
  damageArgument: 8,
  penaltyArgument: 0x0a,
  closeBonus: 0xab,
  unarmedBonus: 0xae,
  rangedBonus: 0xb1,
  kind: 0xa2,
  damage: 0xa5,
  penalty: 0xa8,
  record: 0xab,
  recordBank: 0xad,
  minusX: 0xc0,
  minusY: 0xc3,
  offsetX: 0xba,
  offsetY: 0xbd,
};
const states = new WeakMap();
export function shootingState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const raw = workspaceMemory(mem.wram);
  state = Object.defineProperties(
    { hit: hitState(mem), glove: gloveState(mem) },
    Object.fromEntries(
      Object.entries(SHOT_FIELDS).map(([name, at]) => [name, scratchWord(raw, at)]),
    ),
  );
  states.set(mem, state);
  return state;
}
