import { jakeState } from '../state/jake.mjs';
import { runnerState } from '../state/runners.mjs';
import { partyState } from '../state/party.mjs';
// Place the party in reverse order, then every visible and unheld room actor.
// Creation and turn share their returned argument, including selection-path aliases.
import { roomPlacementState, ROOM_ACTOR_CLASS_MASK } from '../state/room-placement.mjs';
import { actorRecordState } from '../state/actor-records.mjs';
import { objectWordIn, setObjectWordIn, setLowObjectWord } from '../state/objects.mjs';
import { sceneRuntime } from '../system/scene-runtime.mjs';
import { taskStop } from '../system/task-stop.mjs';
import { prepareObjectAt } from './object-create.mjs';
import { prepareObjectFacing } from './object-turn.mjs';
import {
  ACTOR_DEPTH_FLAGS,
  ACTOR_KIND,
  ACTOR_RECORD,
  ACTOR_SCRIPT,
  ACTOR_TABLE,
} from '../data/actors.mjs';
import { ROOM_HEADER_ACTOR_COUNT } from '../data/rooms.mjs';
import { RUNNER_LAST_INDEX, RUNNER_OBJECT_NUMBERS } from '../data/runners.mjs';
import { BYTE_BITS, WORD_BITS, WORD_MASK } from '../constants/bits.mjs';

const NONE = WORD_MASK,
  LONG_MASK = 0xffffff,
  // The data bank of the room entry, in which the runner table is read.
  DATA_BANK = 0x80,
  // Even values of a 16-bit index.
  INDEX_WORDS = 0x8000;
// Kind of Jake's figure: it becomes the player figure; his dermal armour adds 2.
const JAKE_KIND = 0x0b,
  DERMAL_ARMOUR_BONUS = 2;
// An actor of the header: x and y words with the coordinate in bits 0-10 and five
// flag bits above (together the height argument of 80:A835), and the actor offset.
const ACTOR_COORDINATE_MASK = 0x7ff,
  ACTOR_BITS_SHIFT = 11,
  ACTOR_Y_BITS_SHIFT = 5,
  HEADER_ACTOR_Y = 2,
  HEADER_ACTOR_OFFSET = 4,
  HEADER_ACTOR_BYTES = 6;
// Actor flags bits 6 and 7 become bits 15 and 0 of the depth order.
const DEPTH_FRONT_SHIFT = 9,
  DEPTH_BACK_SHIFT = 7;

const readWord = (mem, at) =>
  mem.read8(at & LONG_MASK) | (mem.read8((at + 1) & LONG_MASK) << BYTE_BITS);
const depthOrder = (flags) =>
  (((flags & ACTOR_DEPTH_FLAGS) << DEPTH_FRONT_SHIFT) & WORD_MASK) |
  ((flags >>> DEPTH_BACK_SHIFT) & 1);

// The word index of the runner with this object number, searched from the last row
// down. When none matches (the game's group holds runners only) the search goes on
// as the original's 16-bit index wraps: below the table, then from 81:96FE down;
// it stops at a frontier when every index was read.
function runnerIndex(mem, number) {
  for (let n = 0, x = RUNNER_LAST_INDEX; n < INDEX_WORDS; n++, x = (x - 2) & WORD_MASK)
    if (readWord(mem, (DATA_BANK << WORD_BITS) + RUNNER_OBJECT_NUMBERS + x) === number) return x;
  return taskStop('group_runner_required', { number });
}

// Create the group members at the start position (80:A2FA), a sequence. The player
// figure and the dialog window are reset first; the last member comes first.
export function* createGroupSequence(h) {
  const { mem, wram } = sceneRuntime(h),
    state = roomPlacementState(wram);
  yield () => {
    state.room.playerObject = NONE;
    state.room.dialogWindow = NONE;
  };
  for (let member = partyState(mem).lastMember; member >= 0; member--) {
    const kind = partyState(mem).member(member).kind;
    let creation, facing;
    yield () => {
      state.memberIndex = member;
      creation = prepareObjectAt(mem, {
        get x() {
          return state.room.startX;
        },
        get y() {
          return state.room.startY;
        },
        get height() {
          return state.room.startHeight;
        },
        kind,
        get script() {
          const number = partyState(mem).member(member).number;
          return readWord(mem, ACTOR_TABLE + ACTOR_SCRIPT + number);
        },
      });
    };
    yield () => creation.create(h.a);
    yield () => {
      if (kind === JAKE_KIND) state.room.playerObject = creation.result;
      facing = prepareObjectFacing(mem, {
        get direction() {
          return state.room.startDirection;
        },
      });
    };
    yield () => facing.turn();
    yield () => {
      const slot = facing.result,
        number = partyState(mem).member(member).number;
      // Only a failed creation (no free slot) and a turn through the selection path
      // leave a slot past the object tables, which the original reaches through its
      // data bank 80 (in ROM above 2000).
      setLowObjectWord(wram, 'number', slot, number);
      setObjectWordIn(wram, 'depthOrder', slot, depthOrder(mem.read8(ACTOR_TABLE + number)));
      setObjectWordIn(wram, 'record', slot, readWord(mem, ACTOR_TABLE + ACTOR_RECORD + number));
      const index = runnerIndex(mem, number),
        armour = runnerState(mem, index / 2).armour.rating;
      setObjectWordIn(wram, 'armour', slot, armour);
      if (kind !== JAKE_KIND)
        setObjectWordIn(
          wram,
          'flags',
          slot,
          objectWordIn(wram, 'flags', slot) | ROOM_ACTOR_CLASS_MASK,
        );
      else if (jakeState(mem).dermalArmour)
        setObjectWordIn(wram, 'armour', slot, armour + DERMAL_ARMOUR_BONUS);
      partyState(mem).member(member).slot = slot;
    };
  }
}

// Create the room's actors (80:A3B6), a sequence: each actor whose flags or the story
// stage are not zero and whose state record (if any) has no holder. Leaves the start
// of the room lists behind the actors in direct page word 9A.
export function* placeRoomActorsSequence(h) {
  const { mem, wram } = sceneRuntime(h),
    state = roomPlacementState(wram),
    header = state.room.header.address,
    count = mem.read8((header + ROOM_HEADER_ACTOR_COUNT) & LONG_MASK);
  let offset = ROOM_HEADER_ACTOR_COUNT + 1;
  if (count) yield () => (state.actorsLeft = count);
  for (let left = count; left > 0; left--) {
    const x = readWord(mem, header + offset),
      y = readWord(mem, header + offset + HEADER_ACTOR_Y),
      actor = readWord(mem, header + offset + HEADER_ACTOR_OFFSET);
    offset += HEADER_ACTOR_BYTES;
    const flags = mem.read8((ACTOR_TABLE + actor) & LONG_MASK),
      record = readWord(mem, ACTOR_TABLE + ACTOR_RECORD + actor),
      shown = (flags | state.room.storyStage) !== 0;
    let create = shown;
    let creation;
    yield () => {
      creation = prepareObjectAt(mem, {
        x: x & ACTOR_COORDINATE_MASK,
        y: y & ACTOR_COORDINATE_MASK,
        height: (x >>> ACTOR_BITS_SHIFT) | ((y >>> ACTOR_BITS_SHIFT) << ACTOR_Y_BITS_SHIFT),
      });
      state.actorFlags = flags;
      if (shown) state.actorRecord = record;
      if (shown && record) create = actorRecordState(mem, record).holder === NONE;
    };
    if (create) {
      yield () => {
        creation.update({
          get kind() {
            return readWord(mem, ACTOR_TABLE + ACTOR_KIND + actor);
          },
          get script() {
            return readWord(mem, ACTOR_TABLE + ACTOR_SCRIPT + actor);
          },
        });
      };
      yield () => creation.create(h.a);
      yield () => {
        const slot = creation.result;
        setObjectWordIn(wram, 'number', slot, actor);
        setObjectWordIn(wram, 'depthOrder', slot, depthOrder(state.actorFlags));
        setObjectWordIn(wram, 'record', slot, state.actorRecord);
      };
    }
    yield () => (state.actorsLeft = left - 1);
  }
  yield () => (state.room.actorsEnd.offset = offset + state.room.header.offset);
}
