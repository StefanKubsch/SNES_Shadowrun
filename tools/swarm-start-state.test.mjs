import { detachObjectWork } from '../src/state/object-work.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSide } from './lift-function-harness.mjs';
import { detachObjectStorage, setObjectWord, objectWord } from '../src/state/objects.mjs';
import { swarmState } from '../src/state/swarm.mjs';
import { objectCreationState } from '../src/state/object-creation.mjs';
import { startPathSwarm, startWaveSwarm, circleSwarmLeader } from '../src/game/swarm-start.mjs';
import { WAVE_TABLE } from '../src/game/object-bob.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { cartridge } from './cartridge-harness.mjs';
import { LAST_CREATION_SLOT } from '../src/state/object-creation.mjs';
import { CIRCLE_PHASE } from '../src/data/wram.mjs';
import {
  startPathSwarm as nativePath,
  startWaveSwarm as nativeWave,
} from '../src/script/native-swarm-start.mjs';

for (const detached of [false, true])
  for (const fails of [false, true])
    test(`circle publishes the turn object before its final phase observation (${detached}, failure=${fails})`, () => {
      const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present),
        state = swarmState(mem),
        creation = objectCreationState(mem.wram);
      if (detached) {
        detachObjectStorage(mem.wram);
        detachObjectWork(mem.wram);
      }
      state.circleLeader = 2;
      state.circleFollowerCountdown = 0xffff;
      for (const slot of [2, 4]) {
        setObjectWord(mem, 'direction', slot, 1);
        setObjectWord(mem, 'selection', slot, 0xffff);
      }
      creation.kind = 0x7788;
      const read = mem.read16.bind(mem),
        failure = new Error('phase unavailable');
      let phaseReads = 0;
      mem.read16 = (at) => {
        if (at === 0x800000 + CIRCLE_PHASE && ++phaseReads === 4) {
          assert.equal(creation.kind, 2);
          if (fails) throw failure;
          creation.kind = 4;
        }
        return read(at);
      };
      if (fails) {
        assert.throws(
          () => circleSwarmLeader(mem, { mem }),
          (error) => error === failure,
        );
        assert.equal(creation.kind, 2);
        assert.equal(objectWord(mem, 'direction', 4), 1);
      } else {
        circleSwarmLeader(mem, { mem });
        assert.equal(creation.kind, 4);
        assert.equal(objectWord(mem, 'direction', 4), 0);
      }
      assert.equal(phaseReads, 4);
      assert.equal(objectWord(mem, 'direction', 2), 1);
      assert.equal(state.circleFollowerCountdown, 0xffff);
    });

test('native swarm adapters capture flagged origins and return the final caller result', () => {
  const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present),
    creation = objectCreationState(mem.wram),
    state = swarmState(mem),
    a = { mem, dataBank: 0x80 };
  detachObjectWork(mem.wram);
  creation.kind = 0x80;
  assert.equal(nativePath(a), 0x106);
  assert.equal(state.swarmFourOrigin, 0);
  creation.kind = 1;
  assert.equal(nativeWave(a), 0xdf);
  assert.equal(state.swarmTwelveOrigin, 0);
});

for (const detached of [false, true])
  test(`path members use returned caller values through partial allocation (${detached})`, () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present),
      creation = objectCreationState(mem.wram),
      state = swarmState(mem);
    if (detached) {
      detachObjectStorage(mem.wram);
      detachObjectWork(mem.wram);
    }
    setObjectWord(mem, 'kind', LAST_CREATION_SLOT, 0xffff);
    setObjectWord(mem, 'kind', LAST_CREATION_SLOT - 2, 0xffff);
    creation.drawIndex = 0xfffe;
    let appends = 0;
    const a = {
      mem,
      dataBank: 0x80,
      tasks: {
        append(script) {
          assert.equal(script, 0x32f);
          appends++;
          creation.kind = 4;
          return 6;
        },
      },
    };
    startPathSwarm(mem, a, 0x80);
    assert.equal(appends, 2);
    assert.deepEqual(
      [0, 2, 4, 6].map((offset) => state.readMember(offset)),
      [4, 4, 6, 6],
    );
    assert.equal(objectWord(mem, 'kind', LAST_CREATION_SLOT), 0x106);
    assert.equal(objectWord(mem, 'kind', LAST_CREATION_SLOT - 2), 0x106);
    assert.equal(objectWord(mem, 'task', 4), 6);
    assert.equal(creation.drawIndex, 2);
  });

for (const detached of [false, true])
  test(`swarm creation retains full-slot arguments, origin aliases and final follower (${detached})`, () => {
    const { mem, a } = createSide({ seed: 1, wram: new Uint8Array(0x20000) }, new Map());
    if (detached) {
      detachObjectStorage(mem.wram);
      detachObjectWork(mem.wram);
    }
    const state = swarmState(mem),
      creation = objectCreationState(mem.wram);
    setObjectWord(mem, 'x', 0, 100);
    setObjectWord(mem, 'y', 0, 200);
    setObjectWord(mem, 'height', 0, 300);
    creation.kind = 0x80;
    startPathSwarm(mem, a, 0x80);
    assert.equal(state.swarmFourOrigin, 0);
    assert.deepEqual(
      [state.swarmOriginX, state.swarmOriginY, state.swarmOriginHeight],
      [100, 200, 300],
    );
    for (let offset = 0; offset < 8; offset += 2) assert.equal(state.readMember(offset), 6);
    assert.equal(creation.kind, 0x106);
    assert.equal(state.pathSpeedXyGoal, 0x100);
    creation.kind = 1;
    startWaveSwarm(mem, a, 1);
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
