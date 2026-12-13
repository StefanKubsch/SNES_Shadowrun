import { frameRequests } from '../platform/frame-requests.mjs';
// Draw-list sorting and sprite-pass state: the sort keys, the index of the next sprite
// and the hiding of the sprites left over.
import * as W from '../data/wram.mjs';
import {
  OBJECT_LIST_FIELDS,
  objectDrawList,
  drawEntryInLowMirror,
  drawIndexField,
} from './object-lists.mjs';
import { SPRITE_COUNT, SPRITE_HIDDEN_TOP, spriteTable } from './sprites.mjs';
import { sceneRoomState } from './scene-room.mjs';
import { ownedField } from './named-fields.mjs';
import { serviceWords } from './service-words.mjs';
import { spriteDrawWords } from './object-sprites.mjs';
import { BYTE_MASK } from '../constants/bits.mjs';
import { taskStop } from '../system/task-stop.mjs';
export const SPRITE_NOT_DRAWN = W.OBJECT_NOT_DRAWN;
// The sort keys are the pass's own words (service-words.mjs); the sprite index is the
// object sprites' word (object-sprites.mjs), which the list sets.
const sortWords = serviceWords({
  firstKey: 0x11,
  secondKey: 0x14,
  firstObject: 0x17,
  position: 0x1a,
});
const states = new WeakMap();
export function spritePassState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const drawList = objectDrawList(wram),
    sprites = spriteTable(wram);
  state = Object.defineProperties(
    {
      sort: Object.defineProperties({}, sortWords(wram)),
      readObject(offset, shift = 0) {
        if (!drawEntryInLowMirror(offset, shift))
          taskStop('object_slot_required', {
            base: OBJECT_LIST_FIELDS.draw + shift,
            index: offset,
          });
        return drawList.read(offset, shift);
      },
      writeObject: (offset, value) => drawList.write(offset, value),
      // Every sprite large and left of column 256.
      resetSizes() {
        for (let n = 0; n < SPRITE_COUNT; n++) sprites.x[n] &= BYTE_MASK;
        sprites.large.fill(1);
      },
      // The sprites from the next index on, hidden.
      hideRemaining() {
        const first = state.spriteIndex;
        if (first > SPRITE_COUNT) taskStop('task_sprite_clear_target_open', { index: first });
        sprites.y.fill(SPRITE_HIDDEN_TOP, first);
      },
    },
    {
      spriteIndex: spriteDrawWords(wram).spriteIndex,
      lastIndex: drawIndexField(wram),
      jobs: ownedField(wram, frameRequests, 'jobs'),
      player: ownedField(wram, sceneRoomState, 'playerObject'),
    },
  );
  states.set(wram, state);
  return state;
}
