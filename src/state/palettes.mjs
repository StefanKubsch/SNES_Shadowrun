// Scene/object palette allocation, animation cycles and colour-effect state.
// Encoded colour-table pointers and upload offsets remain presentation bridges.
import { SCENE_ROOM_FIELDS, sceneRoomState } from './scene-room.mjs';
import { stateField } from './named-fields.mjs';
import { workspaceMemory } from './workspace.mjs';
import { workspaceWord } from './workspace-words.mjs';
import { taskStop } from '../system/task-stop.mjs';
export const PALETTE_CAPACITY = Object.freeze({
  scene: SCENE_ROOM_FIELDS.paletteSlots.count,
  objects: SCENE_ROOM_FIELDS.objectPaletteSlots.count,
  cycles: SCENE_ROOM_FIELDS.paletteStep.count,
});
const PALETTE_SCRATCH = { paletteOffset: 0x6b, cycleRecord: 0xa2 },
  LOW_MIRROR_END = 0x2000;
const CYCLE_FIELDS = {
  step: 'paletteStep',
  progress: 'paletteProgress',
  direction: 'paletteDirection',
  bytes: 'paletteBytes',
  table: 'paletteTable',
  count: 'cycleCount',
  index: 'paletteIndex',
};
const PALETTE_FIELDS = {
  sceneCount: 'paletteCount',
  sceneUpload: 'paletteUpload',
  requestPointer: 'paletteRequestPointer',
  requestSlotOffset: 'paletteRequestSlot',
  uploadBytes: 'objectPaletteBytes',
  colourRequest: 'colourRequest',
  colourPhase: 'colourPhase',
};
const states = new WeakMap();
export function paletteState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const raw = workspaceMemory(wram),
    field = (name, index = 0) => stateField(raw, SCENE_ROOM_FIELDS, sceneRoomState, name, index),
    cycles = new Map(),
    accesses = new Map(),
    end = field('paletteEnd');
  const entry = (name, offset, guarded = false) => {
    const layout = SCENE_ROOM_FIELDS[name];
    if (guarded && layout.base + offset + 1 >= LOW_MIRROR_END)
      taskStop('palette_slot_required', { base: layout.base, index: offset });
    let entries = accesses.get(name);
    if (!entries) accesses.set(name, (entries = new Map()));
    let access = entries.get(offset);
    if (!access) {
      access = field(name, offset / 2);
      entries.set(offset, access);
    }
    return access;
  };
  state = Object.defineProperties(
    {
      cycle(index) {
        let cycle = cycles.get(index);
        if (!cycle) {
          cycle = Object.defineProperties(
            {},
            Object.fromEntries(
              Object.entries(CYCLE_FIELDS).map(([name, source]) => [name, field(source, index)]),
            ),
          );
          cycles.set(index, cycle);
        }
        return cycle;
      },
      readSceneSlot: (offset) => entry('paletteSlots', offset).get(),
      writeSceneSlot: (offset, value) => entry('paletteSlots', offset).set(value),
      writeSceneList: (offset, value) => entry('paletteList', offset).set(value),
      readObjectSlot: (offset) => entry('objectPaletteSlots', offset, true).get(),
      writeObjectSlot: (offset, value) => entry('objectPaletteSlots', offset, true).set(value),
      readUpload: (offset) => entry('objectPaletteList', offset, true).get(),
      writeUpload: (offset, value) => entry('objectPaletteList', offset, true).set(value),
    },
    {
      ...Object.fromEntries(
        Object.entries(PALETTE_FIELDS).map(([name, source]) => [name, field(source)]),
      ),
      ...Object.fromEntries(
        Object.entries(PALETTE_SCRATCH).map(([name, at]) => [name, workspaceWord(raw, at)]),
      ),
      cycleCount: {
        get: () => end.get() / 2,
        set: (value) => {
          end.set(value * 2);
        },
      },
    },
  );
  states.set(wram, state);
  return state;
}
