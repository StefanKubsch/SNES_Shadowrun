// Draw-list sorting and sprite-pass state. The write offset and hide-jump metadata
// stay compatibility values while per-object sprite/occlusion consumers migrate.
import * as W from '../data/wram.mjs';
import {
  OBJECT_LIST_FIELDS,
  objectDrawList,
  drawEntryInLowMirror,
  drawIndexField,
  objectListWordField,
} from './object-lists.mjs';
import { SPRITE_FIELDS, spriteTable } from './sprites.mjs';
import { sceneRoomState } from './scene-room.mjs';
import { indexedField, ownedField } from './named-fields.mjs';
import { workspaceWord } from './workspace-words.mjs';
import { serviceWords } from './service-words.mjs';
import { OAM_HIGH_ALL_LARGE } from '../constants/ppu.mjs';
import { BYTE_BITS, BYTE_MASK, WORD_MASK } from '../constants/bits.mjs';
import { taskStop } from '../system/task-stop.mjs';
export const SPRITE_NOT_DRAWN = W.OBJECT_NOT_DRAWN;
// The sort keys and the hide jump are the pass's own words (service-words.mjs); the
// draw offset at 84 lies outside the state scratch and stays a scratch slot word.
const sortWords = serviceWords({
    firstKey: 0x11,
    secondKey: 0x14,
    firstObject: 0x17,
    position: 0x1a,
  }),
  hideWords = serviceWords({ hideJump: 0x0e });
const PASS_FIELDS = { offset: 0x84 };
const HIDE_SEQUENCE = 0xb933,
  STORE_BYTES = 3,
  HIDDEN_Y = 0xf0;
const states = new WeakMap();
export function spritePassState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const drawList = objectDrawList(wram),
    ys = new Map(),
    fields = (layout) =>
      Object.fromEntries(
        Object.entries(layout).map(([name, at]) => [name, workspaceWord(wram, at)]),
      );
  const y = (index) => {
    let value = ys.get(index);
    if (!value) {
      value = indexedField(wram, SPRITE_FIELDS, spriteTable, 'y', index);
      ys.set(index, value);
    }
    return value;
  };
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
      writeY: (index, value) => y(index).set(value),
      readY: (index) => y(index).get(),
      resetSizes() {
        const { sizes } = spriteTable(wram);
        for (let offset = 0; offset < sizes.length; offset += 2) {
          sizes[offset] = OAM_HIGH_ALL_LARGE & BYTE_MASK;
          sizes[offset + 1] = OAM_HIGH_ALL_LARGE >>> BYTE_BITS;
        }
      },
      hideRemaining() {
        const offset = state.offset,
          half = offset >>> 1,
          first = half + (half >>> 1) + (half & 1),
          sum = (first & WORD_MASK) + HIDE_SEQUENCE + (first > WORD_MASK ? 1 : 0),
          target = sum & WORD_MASK;
        state.hideJump = target;
        const firstHidden = (target - HIDE_SEQUENCE) / STORE_BYTES;
        if (
          !Number.isInteger(firstHidden) ||
          firstHidden < 0 ||
          firstHidden > SPRITE_FIELDS.y.count
        )
          taskStop('task_sprite_clear_target_open', { target });
        for (let index = firstHidden; index < SPRITE_FIELDS.y.count; index++)
          y(index).set(HIDDEN_Y);
      },
    },
    {
      ...fields(PASS_FIELDS),
      ...hideWords(wram),
      lastIndex: drawIndexField(wram),
      jobs: objectListWordField(wram, W.NMI_JOB_LISTS),
      player: ownedField(wram, sceneRoomState, 'playerObject'),
    },
  );
  states.set(wram, state);
  return state;
}
