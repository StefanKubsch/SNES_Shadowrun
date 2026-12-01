// Player control and aim state. Caller arguments and facing workspace retain their
// live aliases, including the original action-entry argument on aim release.
import { gloveState } from './glove.mjs';
import { COMBAT_FIELDS, combatState } from './combat.mjs';
import { stateField } from './named-fields.mjs';
import { workspaceMemory } from './workspace.mjs';
import { workspaceWord } from './workspace-words.mjs';
const FACING_SCRATCH = {
  gloveX: 0x1a,
  gloveY: 0x1d,
  signX: 0x14,
  signY: 0x17,
  sizeX: 0x0e,
  sizeY: 0x11,
};
const CONTROL_ARGUMENTS = { actorArgument: 0, valueArgument: 2 };
const states = new WeakMap();
export function playerControlState(mem) {
  let state = states.get(mem);
  if (state) return state;
  const raw = workspaceMemory(mem.wram),
    descriptors = {};
  for (const [name, field] of Object.entries({
    idle: 'playerIdle',
    aimingWeapon: 'aimingWeapon',
    aimingSpell: 'aimingSpell',
    aimTarget: 'aimTarget',
    aimAction: 'aimAction',
    spellScript: 'spellScript',
  }))
    descriptors[name] = stateField(mem, COMBAT_FIELDS, combatState, field);
  for (const [name, at] of Object.entries(CONTROL_ARGUMENTS))
    descriptors[name] = workspaceWord(raw, at);
  state = Object.defineProperties(
    {
      glove: gloveState(mem),
      facing: Object.defineProperties(
        {},
        Object.fromEntries(
          Object.entries(FACING_SCRATCH).map(([name, at]) => [name, workspaceWord(raw, at)]),
        ),
      ),
    },
    descriptors,
  );
  states.set(mem, state);
  return state;
}
