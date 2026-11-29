// Query room headers and monotonically raise the story-stage mask.
import { roomTransitionState } from '../state/room-transition.mjs';
import { ROOM_TABLE } from '../data/rooms.mjs';
import { BYTE_MASK, LONG_MASK, WORD_BITS, WORD_MASK } from '../constants/bits.mjs';

const ROOM_SHIFT = 3,
  // The bit of the room the third doubling shifts into the carry.
  ROOM_CARRY_BIT = WORD_BITS - ROOM_SHIFT,
  // The 17 bits of the rotation through the carry; the X loop runs 65536 times for 0.
  ROTATION_BITS = WORD_BITS + 1,
  LOOP_WRAP = 0x10000;

const longWord = (mem, address) => mem.read16(address & LONG_MASK);

// The room table offset of room as the original forms it.
const roomEntry = (room) =>
  (((room << ROOM_SHIFT) & WORD_MASK) + room + ((room >>> ROOM_CARRY_BIT) & 1)) & WORD_MASK;

// 80:CCCC: the header word of the room.
export const roomHeader = (mem, room) => longWord(mem, ROOM_TABLE + roomEntry(room));
// 80:CCB9: the header word of the current room.
export const currentRoomHeader = (mem) => roomHeader(mem, roomTransitionState(mem.wram).room);
// 80:D134: the story stage (low byte).
export const storyStage = (mem) => roomTransitionState(mem.wram).storyStage & BYTE_MASK;

// The stage word of stage n: the carry bit 16 rotated left n times within 17 bits.
function stageWord(stage) {
  const turns = (stage === 0 ? LOOP_WRAP : stage) % ROTATION_BITS,
    bit = (WORD_BITS + turns) % ROTATION_BITS;
  return (1 << bit) & WORD_MASK;
}
// 80:CCA4: raise the story stage to stage n unless it is past it.
export function raiseStoryStage(mem, stage) {
  const word = stageWord(stage);
  if (word >= roomTransitionState(mem.wram).storyStage)
    roomTransitionState(mem.wram).storyStage = word;
}
