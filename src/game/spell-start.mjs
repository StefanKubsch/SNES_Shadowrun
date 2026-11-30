// Start the selected spell, reading its current level when the task is created.
import { spellSelectionState } from '../state/spell-selection.mjs';
import { argumentWords, tasksOf } from '../script/task-api.mjs';

export function startSelectedSpell(mem, a) {
  const spell = spellSelectionState(mem);
  spell.prepareCast();
  tasksOf(a).append(spell.script, argumentWords(mem, spell.script));
}
