// Test inclusive room zones, append matching scripts and enter the first exit.
import { mainLoopState } from '../state/main-loop.mjs';
import { enterRoomSequence } from './room-entry.mjs';
import { appendScriptFrom } from '../script/task-api.mjs';
import { taskArgumentSource } from '../state/script-calls.mjs';
import { BYTE_MASK, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
import { roomListRecord } from '../content/room-records.mjs';
import { roomListAddress, roomListWord } from '../content/room-lists.mjs';
import { lowObjectWord } from '../state/objects.mjs';

const POSITION_SHIFT = 2,
  ZONE_BYTES = 14,
  // A zone's data word follows its six limit words.
  ZONE_DATA = 12,
  // Three axes (x, y, height), each with a lowest and a highest limit.
  AXES = 3,
  LISTS = 2;

// The zone lists through the live long pointer: the loaded script list or its
// successor, otherwise read as the original's [9D],Y.
const list = (mem, state, offset) =>
  roomListWord(mem, roomListAddress(mem, state.room.scriptList.address), offset);
function listRecord(mem, state, index) {
  const scripts = roomListRecord(mem, state.room.scriptList.address);
  return index && scripts ? roomListRecord(mem, scripts.next) : scripts;
}

// Whether the zone at offset contains the captured position. The limit words in
// their order: lowest x, y and height, then highest; the first failing limit
// skips the rest of the zone.
function zoneContains(mem, state, entry, offset, x, y, height) {
  for (let n = 0; n < 2 * AXES; n++) {
    const limit = entry?.box?.[n] ?? list(mem, state, (offset + 2 * n) & WORD_MASK),
      axis = n % AXES,
      value = axis === 0 ? x : axis === 1 ? y : height;
    if (n < AXES ? value < limit : limit < value) return false;
  }
  return true;
}

// Test the captured player position against inclusive zones, keeping the live list
// pointer and counter across task creation. The first matching exit changes rooms.
export function* playerZonesSequence(h, events, zones = {}) {
  const { a } = h,
    { mem } = a,
    { wram } = mem,
    state = mainLoopState(mem);
  zones.changed = false;
  const slot = state.room.playerObject;
  if (slot & WORD_SIGN) return;
  let x, y, height;
  yield () => {
    lowObjectWord(wram, 'height', slot);
    x = lowObjectWord(wram, 'x', slot) >>> POSITION_SHIFT;
    y = lowObjectWord(wram, 'y', slot) >>> POSITION_SHIFT;
    height = lowObjectWord(wram, 'height', slot) >>> POSITION_SHIFT;
    state.zone.x = x;
    state.zone.y = y;
    state.zone.height = height;
    state.zone.listIndex = 0;
  };
  let offset = 0;
  for (let index = 0; index < LISTS; index++) {
    state.zone.listIndex = index;
    const start = offset,
      count = listRecord(mem, state, index)?.entries.length ?? list(mem, state, offset) & BYTE_MASK;
    offset = (offset + 1) & WORD_MASK;
    if (!count) continue;
    state.zone.count = count;
    for (;;) {
      const left = (state.zone.count - 1) & WORD_MASK;
      state.zone.count = left;
      if (left & WORD_SIGN) break;
      const entry = listRecord(mem, state, index)?.entries[(offset - start - 1) / ZONE_BYTES];
      if (!zoneContains(mem, state, entry, offset, x, y, height)) {
        offset = (offset + ZONE_BYTES) & WORD_MASK;
        continue;
      }
      const data =
        (index ? entry?.room : entry?.script) ?? list(mem, state, (offset + ZONE_DATA) & WORD_MASK);
      offset = (offset + ZONE_DATA) & WORD_MASK;
      if (index) {
        // A zone of the second list: the scene change, then the next pass.
        yield* enterRoomSequence(h, events, data);
        zones.changed = true;
        return;
      }
      // A zone of the first list: append its script task, then go on.
      offset = (offset + 2) & WORD_MASK;
      yield () => appendScriptFrom(a, data, taskArgumentSource(a));
    }
  }
  // Both lists tested.
  yield () => (state.zone.listIndex = LISTS);
}
