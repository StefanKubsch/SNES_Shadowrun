import { FRAME_REQUEST_FIELDS, frameRequests } from '../platform/frame-requests.mjs';
// Scene/object palette allocation, animation cycles and colour-effect state.
// Encoded colour-table pointers and upload offsets remain presentation bridges. Slot
// offsets outside their tables stop the task, except the object palette upload list:
// the original assigns upload entries without a capacity check, so entries past its
// eight words continue on the object palette slots laid out after it.
import { PALETTE_BUFFER_FIELDS, paletteBuffers } from '../platform/palette-buffers.mjs';
import { SCENE_ROOM_FIELDS, sceneRoomState } from './scene-room.mjs';
import { indexedField, ownedField } from './named-fields.mjs';
import { continuedWord } from './continued-fields.mjs';
import { objectWork } from './object-work.mjs';
import { serviceWords } from './service-words.mjs';
export const PALETTE_CAPACITY = Object.freeze({
  scene: SCENE_ROOM_FIELDS.paletteSlots.count,
  objects: SCENE_ROOM_FIELDS.objectPaletteSlots.count,
  cycles: SCENE_ROOM_FIELDS.paletteStep.count,
});
// The palette offset at 6B is the palette service's own word (service-words.mjs).
// The cycle record is the object work word at A2.
const PALETTE_WORDS = { cycleRecord: 'blastCentre' },
  paletteWords = serviceWords({ paletteOffset: 0x6b });
const UPLOAD_SEGMENTS = [
  [paletteBuffers, PALETTE_BUFFER_FIELDS, 'objectPaletteList'],
  [sceneRoomState, SCENE_ROOM_FIELDS, 'objectPaletteSlots'],
];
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
  const field = (name, index = 0) =>
      name in PALETTE_BUFFER_FIELDS
        ? indexedField(wram, PALETTE_BUFFER_FIELDS, paletteBuffers, name, index)
        : name in FRAME_REQUEST_FIELDS
          ? indexedField(wram, FRAME_REQUEST_FIELDS, frameRequests, name, index)
          : indexedField(wram, SCENE_ROOM_FIELDS, sceneRoomState, name, index),
    cycles = new Map(),
    accesses = new Map(),
    end = ownedField(wram, sceneRoomState, 'paletteEnd');
  const cached = (name, offset, make) => {
    let entries = accesses.get(name);
    if (!entries) accesses.set(name, (entries = new Map()));
    let access = entries.get(offset);
    if (!access) {
      access = make();
      entries.set(offset, access);
    }
    return access;
  };
  const entry = (name, offset) => cached(name, offset, () => field(name, offset / 2)),
    upload = (offset) =>
      cached('upload', offset, () => continuedWord(wram, UPLOAD_SEGMENTS, offset));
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
      readSceneList: (offset) => entry('paletteList', offset).get(),
      writeSceneList: (offset, value) => entry('paletteList', offset).set(value),
      readCycleDirection: (offset) => entry('paletteDirection', offset).get(),
      readObjectSlot: (offset) => entry('objectPaletteSlots', offset).get(),
      writeObjectSlot: (offset, value) => entry('objectPaletteSlots', offset).set(value),
      readUpload: (offset) => upload(offset).get(),
      writeUpload: (offset, value) => upload(offset).set(value),
    },
    {
      ...Object.fromEntries(
        Object.entries(PALETTE_FIELDS).map(([name, source]) => [name, field(source)]),
      ),
      ...Object.fromEntries(
        Object.entries(PALETTE_WORDS).map(([name, field]) => [
          name,
          ownedField(wram, objectWork, field),
        ]),
      ),
      ...paletteWords(wram),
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
