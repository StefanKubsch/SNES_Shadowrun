// A workspace word by its owner: a scratch slot (scratch-slots.mjs), an object work
// word (object-work.mjs), or the compatibility byte path for words without an owner
// (odd addresses, third bytes, one-byte fields, unmigrated workspace). All three see
// the same bytes through the byte boundary, so the choice keeps every alias.
import { stateField } from './named-fields.mjs';
import { OBJECT_WORK_FIELDS, objectWork } from './object-work.mjs';
import { scratchSlotField, isScratchSlot } from './scratch-slots.mjs';
import { scratchWord } from './workspace.mjs';

const workWordAt = [];
for (const [name, { base, bytes }] of Object.entries(OBJECT_WORK_FIELDS))
  if (bytes === 2) workWordAt[base] = name;
export function workspaceWord(mem, at) {
  if (isScratchSlot(at)) return scratchSlotField(mem, at);
  const work = workWordAt[at];
  return work ? stateField(mem, OBJECT_WORK_FIELDS, objectWork, work) : scratchWord(mem, at);
}
