// Shared swarm, orbit and bob state: named scripted motion words of the frontend
// owner. Member and follower lists keep their bus accesses with full index carry.
import * as W from '../data/wram.mjs';
import { dataBankWord, setDataBankWord } from '../system/data-bank.mjs';
import { WORD_MASK } from '../constants/bits.mjs';
import { SCRIPTED_MOTION_NAMES, scriptedMotionWord } from './frontend.mjs';
const states = new WeakMap();
export function swarmState(mem) {
  let state = states.get(mem);
  if (state) return state;
  state = Object.defineProperties(
    {
      readMember: (offset) => dataBankWord(mem, W.SWARM_MEMBERS, offset),
      writeMember: (offset, value) =>
        setDataBankWord(mem, W.SWARM_MEMBERS, offset, value & WORD_MASK),
      writeFollower: (offset, value) =>
        setDataBankWord(mem, W.CIRCLE_FOLLOWERS, offset, value & WORD_MASK),
    },
    Object.fromEntries(
      SCRIPTED_MOTION_NAMES.map((name) => [name, scriptedMotionWord(mem.wram, name)]),
    ),
  );
  states.set(mem, state);
  return state;
}
