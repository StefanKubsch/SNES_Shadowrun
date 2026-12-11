import { jakeState } from '../state/jake.mjs';
import { runnerState } from '../state/runners.mjs';
import { partyState } from '../state/party.mjs';
// Place the party in reverse order, then every visible and unheld room actor.
// Creation and turn share their returned argument, including selection-path aliases.
import { roomPlacementState, ROOM_ACTOR_CLASS_MASK } from '../state/room-placement.mjs';
import { actorRecordState } from '../state/actor-records.mjs';
import { objectWordIn, setObjectWordIn, setLowObjectWord } from '../state/objects.mjs';
import { sceneRuntime } from '../system/scene-runtime.mjs';
import { prepareObjectAt } from './object-create.mjs';
import { prepareObjectFacing } from './object-turn.mjs';
import { ACTOR_DEPTH_FLAGS } from '../data/actors.mjs';
import { actorPlacementContent } from '../content/actors.mjs';
import {
  roomActorList,
  roomActorCount,
  roomActorAt,
  roomActorsEnd,
  placementRunnerIndex,
} from '../content/room-actors.mjs';
import { WORD_MASK } from '../constants/bits.mjs';

const NONE = WORD_MASK;
// Kind of Jake's figure: it becomes the player figure; his dermal armour adds 2.
const JAKE_KIND = 0x0b,
  DERMAL_ARMOUR_BONUS = 2;
// Actor flags bits 6 and 7 become bits 15 and 0 of the depth order.
const DEPTH_FRONT_SHIFT = 9,
  DEPTH_BACK_SHIFT = 7;

const depthOrder = (flags) =>
  (((flags & ACTOR_DEPTH_FLAGS) << DEPTH_FRONT_SHIFT) & WORD_MASK) |
  ((flags >>> DEPTH_BACK_SHIFT) & 1);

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
          return actorPlacementContent(mem, number).script;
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
      setObjectWordIn(
        wram,
        'depthOrder',
        slot,
        depthOrder(actorPlacementContent(mem, number).flags),
      );
      setObjectWordIn(wram, 'record', slot, actorPlacementContent(mem, number).record);
      const index = placementRunnerIndex(mem, number),
        armour = runnerState(mem, index).armour.rating;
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
    actors = roomActorList(mem, state.room.header.address),
    count = roomActorCount(mem, actors);
  if (count) yield () => (state.actorsLeft = count);
  for (let left = count; left > 0; left--) {
    const placement = roomActorAt(mem, actors, count - left),
      actor = placement.number,
      content = actorPlacementContent(mem, actor),
      flags = content.flags,
      record = content.record,
      shown = (flags | state.room.storyStage) !== 0;
    let create = shown;
    let creation;
    yield () => {
      creation = prepareObjectAt(mem, {
        x: placement.x,
        y: placement.y,
        height: placement.height,
      });
      state.actorFlags = flags;
      if (shown) state.actorRecord = record;
      if (shown && record) create = actorRecordState(mem.wram, record).holder === NONE;
    };
    if (create) {
      yield () => {
        creation.update({
          get kind() {
            return content.kind;
          },
          get script() {
            return content.script;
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
  yield () => (state.room.actorsEnd.offset = roomActorsEnd(mem, actors, count));
}
