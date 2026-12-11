import { runnerState } from '../state/runners.mjs';
import { jakeState } from '../state/jake.mjs';
import { playOptionsState, JAKE_STATE_RECORD } from '../state/play-options.mjs';
// Optional player-requested changes. Layout and limits: docs/CHEATS.md.
import { CHEAT } from './cheat-settings.mjs';
import { WORD_MASK } from '../constants/bits.mjs';

export { JAKE_STATE_RECORD } from '../state/play-options.mjs';
export const ATTRIBUTE_MAX = 20,
  ORDINARY_STAT_MAX = 6,
  FIREARMS_MAX = 16;
export const RESOURCE_PER_ATTRIBUTE = 10;
// Called before the damage store and its zero/death decision, rather than
// healing at the next frame after a lethal hit has already woken the task.
export function protectedJakeHealth(a, record, remaining) {
  if (!(a.vm?.cheats & CHEAT.health) || record !== JAKE_STATE_RECORD) return remaining;
  return jakeState(a.mem).maxHealth || remaining;
}

// A pad read is the common boundary for browser changes and recording replay.
// Never populate the zeroed cold-start WRAM before a character exists.
export function applyCheats(game) {
  const mask = game.vm.cheats;
  if (!mask) return;
  const state = playOptionsState(game.memory.wram),
    jake = jakeState(game.memory);
  if (!state.storyStage || !jake.body || !jake.maxHealth) return;
  let refillMagic = false;
  if (mask & CHEAT.stats) {
    jake.body = ATTRIBUTE_MAX;
    jake.strength = jake.charisma = ORDINARY_STAT_MAX;
    jake.maxHealth = ATTRIBUTE_MAX * RESOURCE_PER_ATTRIBUTE;
    for (const name of Object.keys(jake.skills))
      jake.skills[name] = name === 'firearms' ? FIREARMS_MAX : ORDINARY_STAT_MAX;
  }
  if (mask & CHEAT.spells) {
    for (const name of Object.keys(jake.spells)) {
      refillMagic ||= jake.spells[name] !== ORDINARY_STAT_MAX;
      jake.spells[name] = ORDINARY_STAT_MAX;
    }
  }
  if (mask & (CHEAT.stats | CHEAT.spells)) {
    refillMagic ||= jake.magic !== ATTRIBUTE_MAX;
    jake.magic = ATTRIBUTE_MAX;
    if (refillMagic)
      runnerState(game.memory, 0).magicPoints = ATTRIBUTE_MAX * RESOURCE_PER_ATTRIBUTE;
  }
  if (mask & CHEAT.money) {
    state.fundsLow = WORD_MASK;
    state.fundsHigh = WORD_MASK;
  }
  if (state.matrixActive && state.deckerRecord === JAKE_STATE_RECORD) {
    if (mask & CHEAT.stats) state.computerSkill = jake.skills.computer;
    if (mask & CHEAT.health) {
      state.deckerHealth = jake.maxHealth;
      state.matrixHealth = state.deckerHealth;
    }
  }
  if (mask & CHEAT.health && state.health > 0) state.health = jake.maxHealth;
}
