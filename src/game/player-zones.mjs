// Test inclusive room zones, append matching scripts and enter the first exit.
import { mainLoopState } from '../state/main-loop.mjs';
import { enterRoomSequence } from './room-entry.mjs';
import { appendScriptFrom } from '../script/task-api.mjs';
import { taskArgumentSource } from '../state/script-calls.mjs';
import { BYTE_MASK, LONG_MASK, WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
import { roomListRecord } from '../content/room-records.mjs';
import { roomListWord } from '../content/room-lists.mjs';
import { lowObjectWord } from '../state/objects.mjs';

const POSITION_SHIFT = 2,
  ZONE_BYTES = 14,
  // A zone's data word follows its six limit words.
  ZONE_DATA = 12,
  // Three axes (x, y, height), each with a lowest and a highest limit.
  AXES = 3,
  LISTS = 2;

// The limit words in their order: lowest x, y and height, then highest.
const LIMITS = Array.from({ length: 2 * AXES }, (_, n) => n);

// Test the captured player position against inclusive zones, keeping the live list
// pointer and counter across task creation. The first matching exit changes rooms.
export function* playerZonesSequence(h, events, zones = {}) {
  const { a } = h,
    { mem } = a,
    { wram } = mem,
    state = mainLoopState(mem);
  zones.changed = false;
  // The zone lists through the long pointer, read as the original's [9D],Y.
  const list = (offset) => roomListWord(mem, state.room.scriptList.address, offset);
  const slot = state.room.playerObject;
  if (slot & WORD_SIGN) return;
  let position;
  yield () => {
    lowObjectWord(wram, 'height', slot);
    position = ['x', 'y', 'height'].map(
      (field) => lowObjectWord(wram, field, slot) >>> POSITION_SHIFT,
    );
    ['x', 'y', 'height'].forEach((name, n) => {
      state.zone[name] = position[n];
    });
    state.zone.listIndex = 0;
  };
  let offset = 0;
  for (let index = 0; index < LISTS; index++) {
    state.zone.listIndex = index;
    const start = offset,
      content = () => roomListRecord(mem, (state.room.scriptList.address + start) & LONG_MASK),
      count = content()?.entries.length ?? list(offset) & BYTE_MASK;
    offset = (offset + 1) & WORD_MASK;
    if (!count) continue;
    state.zone.count = count;
    for (;;) {
      const left = (state.zone.count - 1) & WORD_MASK;
      state.zone.count = left;
      if (left & WORD_SIGN) break;
      const entry = content()?.entries[(offset - start - 1) / ZONE_BYTES];
      // The first failing limit skips the rest of the zone.
      const failed = LIMITS.find((n) => {
        const limit = entry?.box?.[n] ?? list((offset + 2 * n) & WORD_MASK),
          value = position[n % AXES];
        return n < AXES ? value < limit : limit < value;
      });
      if (failed !== undefined) {
        offset = (offset + ZONE_BYTES) & WORD_MASK;
        continue;
      }
      const data = (index ? entry?.room : entry?.script) ?? list((offset + ZONE_DATA) & WORD_MASK);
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
