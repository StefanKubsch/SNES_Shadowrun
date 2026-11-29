import test from 'node:test';
import assert from 'node:assert/strict';
import { createSide } from './lift-function-harness.mjs';
import { detachObjectStorage, setObjectWord, objectWord } from '../src/state/objects.mjs';
import { swarmState } from '../src/state/swarm.mjs';
import { objectCreationState } from '../src/state/object-creation.mjs';
import { startPathSwarm, startWaveSwarm, circleSwarmLeader } from '../src/game/swarm-start.mjs';
import { WAVE_TABLE } from '../src/game/object-bob.mjs';

for (const detached of [false, true])
  test(`swarm creation retains full-slot arguments, origin aliases and final follower (${detached})`, () => {
    const { mem, a } = createSide({ seed: 1, wram: new Uint8Array(0x20000) }, new Map());
    if (detached) detachObjectStorage(mem.wram);
    const state = swarmState(mem),
      creation = objectCreationState(mem.wram);
    setObjectWord(mem, 'x', 0, 100);
    setObjectWord(mem, 'y', 0, 200);
    setObjectWord(mem, 'height', 0, 300);
    creation.kind = 0x80;
    startPathSwarm(mem, a);
    assert.equal(state.swarmFourOrigin, 0);
    assert.deepEqual(
      [state.swarmOriginX, state.swarmOriginY, state.swarmOriginHeight],
      [100, 200, 300],
    );
    for (let offset = 0; offset < 8; offset += 2) assert.equal(state.readMember(offset), 6);
    assert.equal(creation.kind, 0x106);
    assert.equal(state.pathSpeedXyGoal, 0x100);
    creation.kind = 1;
    startWaveSwarm(mem, a);
    for (let offset = 0; offset < 0x18; offset += 2) assert.equal(state.readMember(offset), 0xdf);
    assert.deepEqual(
      [state.waveTargetX, state.waveTargetY, state.waveTargetHeight],
      [100, 200, 300],
    );
    assert.equal(state.wavePhase, 0);
    state.circleLeader = 0;
    state.circlePhase = 0;
    state.circlePhaseSpeed = 0;
    state.circleSpeed = 0;
    state.circleFollowerCountdown = 1;
    state.circleFollowerIndex = 14;
    const read = mem.read16.bind(mem);
    mem.read16 = (at) =>
      at >= 0x800000 + WAVE_TABLE && at < 0x800000 + WAVE_TABLE + 0x200 ? 0x40 : read(at);
    circleSwarmLeader(mem, a);
    assert.equal(state.circleSpeed, 0xffec);
    assert.equal(state.circleHeightPhase, 0x1ec);
    assert.equal(objectWord(mem, 'height', 0), 0x180);
    assert.equal(objectWord(mem, 'x', 0), 0x6c0);
    assert.equal(objectWord(mem, 'y', 0), 0xb08);
    assert.equal(state.circleFollowerIndex, 16);
    assert.equal(state.circleFollowerCountdown, 0xffff);
    assert.equal(state.swarmOriginY, 0x78);
  });
