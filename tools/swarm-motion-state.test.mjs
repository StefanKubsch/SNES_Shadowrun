import test from 'node:test';
import assert from 'node:assert/strict';
import { createSide } from './lift-function-harness.mjs';
import { detachObjectStorage, objectWord } from '../src/state/objects.mjs';
import { swarmState } from '../src/state/swarm.mjs';
import { roomTransitionState } from '../src/state/room-transition.mjs';
import { moveSwarmAlongPath, moveSwarmWave } from '../src/game/swarm-motion.mjs';
import { WAVE_TABLE } from '../src/game/object-bob.mjs';

for (const detached of [false, true]) {
  test(`swarm path goals and first wave member carry remain distinct (${detached})`, () => {
    const { mem } = createSide({ seed: 1, wram: new Uint8Array(0x20000) }, new Map());
    if (detached) detachObjectStorage(mem.wram);
    const state = swarmState(mem);
    for (let i = 0; i < 13; i++) state.writeMember(i * 2, i * 2);
    state.swarmOriginX = 100;
    state.swarmOriginY = 200;
    state.swarmOriginHeight = 50;
    state.pathSpeedXy = 0x80;
    state.pathSpeedXyGoal = 0x7e;
    state.pathStartHeightGoal = 2;
    const read = mem.read16.bind(mem),
      phases = [];
    mem.read16 = (at) => {
      if (at >= 0x800000 + WAVE_TABLE && at < 0x800000 + WAVE_TABLE + 0x200) {
        phases.push(at - 0x800000 - WAVE_TABLE);
        return 0x40;
      }
      return read(at);
    };
    moveSwarmAlongPath(mem);
    assert.equal(state.pathSpeedXy, 0x7e);
    assert.equal(state.pathStartHeight, 2);
    assert.ok(phases.includes(0x81));
    for (let i = 0; i < 5; i++) {
      assert.equal(objectWord(mem, 'x', i * 2), 100);
      assert.equal(objectWord(mem, 'y', i * 2), 200);
      assert.equal(objectWord(mem, 'height', i * 2), 50);
    }
    state.waveTargetX = 100;
    state.waveTargetY = 200;
    state.waveSecondPhase = 8;
    moveSwarmWave(mem, 0, 0);
    assert.equal(state.swarmOriginX, 98);
    assert.equal(state.swarmOriginY, 198);
    assert.equal(objectWord(mem, 'height', 0), 0x169);
    assert.equal(objectWord(mem, 'height', 2), 0x168);
    assert.equal(objectWord(mem, 'y', 24), (198 - 13 * 0x18) & 0xffff);
  });

  test(`wave target rereads the point cursor between coordinates (${detached})`, () => {
    const { mem } = createSide({ seed: 1, wram: new Uint8Array(0x20000) }, new Map());
    if (detached) detachObjectStorage(mem.wram);
    const points = roomTransitionState(mem.wram).points;
    points.offset = 0x8000;
    points.bank = 0x90;
    const reads = [],
      read = mem.read8.bind(mem);
    mem.read8 = (at) => {
      if (at < 0x908000 || at >= 0x90a000) return read(at);
      reads.push(at);
      if (reads.length === 2) points.offset = 0x9000;
      return reads.length % 2 ? 3 : 0;
    };
    moveSwarmWave(mem, 1, 0);
    assert.deepEqual(reads, [0x908001, 0x908002, 0x909003, 0x909004, 0x909005, 0x909006]);
    const state = swarmState(mem);
    assert.deepEqual([state.waveTargetX, state.waveTargetY, state.waveTargetHeight], [12, 12, 12]);
  });
}
