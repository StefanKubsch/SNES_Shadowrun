// Camera tracking and room-bound workspace over shared named owners.
// The projected coordinates stay shared caller words (the room transition start
// reads them, docs/ROOM-ENTRY-LIFT.md); the box copy and the clamp locals are the
// camera's own service words (service-words.mjs), with the box bank byte below the
// first axis word as in the original.
import { objectWork } from './object-work.mjs';
import { scratchSlotField } from './scratch-slots.mjs';
import { serviceWords } from './service-words.mjs';
import { cameraMaps } from './camera-maps.mjs';
import { sceneRoomState } from './scene-room.mjs';
import { ownedField } from './named-fields.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_BITS } from '../constants/bits.mjs';
// The projected coordinates: the scratch slot at 0E and the object work pointer
// offset at 11.
const PROJECTED_X_SLOT = 0x0e;
const clampWords = serviceWords({
  boxPointer: 0x3e,
  boxBankWord: 0x40,
  axisA: 0x41,
  axisB: 0x44,
  doubleY: 0x47,
  clampedLimit: 0x4a,
});
const BOX_BYTES = 3,
  HIGH_BYTE = BYTE_MASK << BYTE_BITS;
// The diagnostic field retains the original byte offset of the selected limit.
const CLAMP_RESULTS = { aMinimum: 1, aMaximum: 3, bMinimum: 5, bMaximum: 7 };
const states = new WeakMap();
export function cameraState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const descriptors = {};
  for (const name of ['x', 'y', 'speedX', 'speedY'])
    descriptors[name] = ownedField(wram, cameraMaps, name);
  descriptors.player = ownedField(wram, sceneRoomState, 'playerObject');
  descriptors.projectedX = scratchSlotField(wram, PROJECTED_X_SLOT);
  descriptors.projectedY = ownedField(wram, objectWork, 'pointerOffset');
  const clamp = clampWords(wram);
  for (const [name, descriptor] of Object.entries(clamp))
    if (name !== 'boxBankWord') descriptors[name] = descriptor;
  const box = Array.from({ length: BOX_BYTES }, (_, index) =>
    ownedField(wram, cameraMaps, 'box', index),
  );
  descriptors.boxSourceHigh = { get: () => box[1].get() | (box[2].get() << BYTE_BITS) };
  descriptors.boxAddress = {
    get: () => state.boxPointer | ((clamp.boxBankWord.get() & BYTE_MASK) << WORD_BITS),
  };
  state = Object.defineProperties(
    {
      publishClampResult(limit) {
        state.clampedLimit = limit === null ? 0 : CLAMP_RESULTS[limit];
      },
      copyBoxSource() {
        // Byte by byte, as the original copies them.
        state.boxPointer = (state.boxPointer & HIGH_BYTE) | box[0].get();
        state.boxPointer = (state.boxPointer & BYTE_MASK) | (box[1].get() << BYTE_BITS);
        clamp.boxBankWord.set((clamp.boxBankWord.get() & HIGH_BYTE) | box[2].get());
      },
    },
    descriptors,
  );
  states.set(wram, state);
  return state;
}
