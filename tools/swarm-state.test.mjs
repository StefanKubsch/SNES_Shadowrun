import test from 'node:test';
import assert from 'node:assert/strict';
import { createSide } from './lift-function-harness.mjs';
import { detachObjectStorage, objectWord } from '../src/state/objects.mjs';
import { swarmState } from '../src/state/swarm.mjs';
import { startSwarmOrbit, setSwarmHeightPhaseGoal } from '../src/game/swarm-setup.mjs';
import { bobObject, advanceOrbit, WAVE_TABLE } from '../src/game/object-bob.mjs';

test(`swarm reset retains shared phase aliases and bob/orbit wrapping`, () => {
  const { mem } = createSide({ seed: 1, wram: new Uint8Array(0x20000) }, new Map());
  detachObjectStorage(mem.wram);
  const state = swarmState(mem);
  startSwarmOrbit(mem, 6);
  assert.equal(state.circleLeader, 6);
  assert.equal(state.circleFollowerCountdown, 0x64);
  assert.equal(state.wavePhase, 0x64);
  for (let offset = 0; offset < 0x20; offset += 2) assert.equal(state.readMember(offset), 0x180);
  assert.equal(state.swarmFourOrigin, 0x180);
  setSwarmHeightPhaseGoal(mem, 0xffff);
  assert.equal(state.pathStartHeightGoal, 0x1fe);
  state.bobPhase = 0x1f0;
  const read = mem.read16.bind(mem);
  mem.read16 = (at) =>
    at >= 0x800000 + WAVE_TABLE && at < 0x800000 + WAVE_TABLE + 0x200 ? 0x40 : read(at);
  bobObject(mem, 6, false);
  assert.equal(state.bobPhase, 0x10);
  assert.equal(objectWord(mem, 'height', 6), 0x168);
  state.writeMember(0, 0x1fe);
  advanceOrbit(mem, 6, 0);
  assert.equal(state.readMember(0), 6);
  assert.equal(objectWord(mem, 'height', 6), 0x1f4);
  assert.equal(objectWord(mem, 'x', 6), 0x688);
  // Members and followers are scripted motion entries; the orbit slots are fixed
  // entries 0 to 14, so an offset outside the field or between words stops.
  state.writeFollower(0x0e, 0x12345);
  assert.equal(state.readMember(0x1e), 0x2345);
  const stop = { reason: 'state_index_open' };
  assert.throws(() => state.writeMember(0xffff, 1), stop);
  assert.throws(() => state.readMember(1), stop);
  assert.throws(() => state.readMember(0x6c), stop);
});
