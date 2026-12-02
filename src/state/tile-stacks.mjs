// Interned tile triples, reference counts, hash links and the free stack. Offsets
// retain the original unwrapped byte aliases, including the previous link at FFFF.
import { CAMERA_MAP_FIELDS, cameraMaps } from './camera-maps.mjs';
import { stateField } from './named-fields.mjs';
import { workspaceMemory } from './workspace.mjs';
import { workspaceWord } from './workspace-words.mjs';
export const TILE_STACK_LAYOUT = Object.freeze({
  lastOffset: (CAMERA_MAP_FIELDS.stackFirst.count - 1) * 2,
  lastBucket: (CAMERA_MAP_FIELDS.stackHeads.count - 1) * 2,
});
const PENDING_FIELDS = { first: 0x1a, second: 0x1c, third: 0x1e, freeOffset: 0x20 };
const STACK_FIELDS = {
  first: 'stackFirst',
  second: 'stackSecond',
  third: 'stackThird',
  next: 'stackNext',
  previous: 'stackPrevious',
  uses: 'stackUses',
};
const states = new WeakMap();
export function tileStacksState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram),
    entries = new Map(),
    tables = new Map();
  const access = (name, offset) => {
    let table = tables.get(name);
    if (!table) tables.set(name, (table = new Map()));
    let field = table.get(offset);
    if (!field) {
      field = stateField(raw, CAMERA_MAP_FIELDS, cameraMaps, name, offset / 2);
      table.set(offset, field);
    }
    return field;
  };
  state = Object.defineProperties(
    {
      entry(offset) {
        let entry = entries.get(offset);
        if (!entry) {
          entry = Object.defineProperties(
            {},
            Object.fromEntries(
              Object.entries(STACK_FIELDS).map(([name, field]) => [name, access(field, offset)]),
            ),
          );
          entries.set(offset, entry);
        }
        return entry;
      },
      readFree: (offset) => access('stackFree', offset).get(),
      writeFree: (offset, value) => access('stackFree', offset).set(value),
      readHead: (offset) => access('stackHeads', offset).get(),
      writeHead: (offset, value) => access('stackHeads', offset).set(value),
      writePending(offset, value) {
        raw.write16Bank0(PENDING_FIELDS.first + offset, value);
      },
    },
    Object.fromEntries(
      Object.entries(PENDING_FIELDS).map(([name, at]) => [name, workspaceWord(raw, at)]),
    ),
  );
  states.set(wram, state);
  return state;
}
