// Start the selected spell, reading its current level when the task is created.
import { spellSelectionState } from '../state/spell-selection.mjs';
import { appendSelectedScriptFrom } from '../script/task-api.mjs';
import { scriptCallState } from '../state/script-calls.mjs';

export function startSelectedSpell(mem, a) {
  const spell = spellSelectionState(mem);
  spell.prepareCast();
  appendSelectedScriptFrom(a, spell, scriptCallState(mem));
}
