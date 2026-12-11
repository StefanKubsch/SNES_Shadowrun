// Shared swarm, orbit and bob state: named scripted motion words of the frontend
// owner. The member slots (also the orbit phases) start the scripted motion words and
// the circle follower slots follow 16 bytes later; members and followers are entries
// of that field at a byte offset, and an offset outside it stops the task.
import { STATE_LAYOUT } from './state-layout.mjs';
import * as W from '../data/wram.mjs';
import { WORD_MASK } from '../constants/bits.mjs';
import { indexedField } from './named-fields.mjs';
import {
  FRONTEND_FIELDS,
  SCRIPTED_MOTION_NAMES,
  frontendState,
  scriptedMotionWord,
} from './frontend.mjs';
const MEMBERS = W.SWARM_MEMBERS - STATE_LAYOUT.frontend.scriptedMotion,
  FOLLOWERS = W.CIRCLE_FOLLOWERS - STATE_LAYOUT.frontend.scriptedMotion;
const entry = (wram, start, offset) =>
  indexedField(wram, FRONTEND_FIELDS, frontendState, 'scriptedMotion', (start + offset) / 2);
const states = new WeakMap();
export function swarmState(mem) {
  let state = states.get(mem);
  if (state) return state;
  state = Object.defineProperties(
    {
      readMember: (offset) => entry(mem.wram, MEMBERS, offset).get(),
      writeMember: (offset, value) => entry(mem.wram, MEMBERS, offset).set(value & WORD_MASK),
      writeFollower: (offset, value) => entry(mem.wram, FOLLOWERS, offset).set(value & WORD_MASK),
    },
    Object.fromEntries(
      SCRIPTED_MOTION_NAMES.map((name) => [name, scriptedMotionWord(mem.wram, name)]),
    ),
  );
  states.set(mem, state);
  return state;
}
