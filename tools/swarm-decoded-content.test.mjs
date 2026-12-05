import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { tableLowByte } from '../src/data/named-tables.mjs';
import { swarmWaypointWord } from '../src/content/room-lists.mjs';
import { roomListRecord } from '../src/content/room-records.mjs';
import { swarmState } from '../src/state/swarm.mjs';
import { objectTable, objectWord } from '../src/state/objects.mjs';
import { bobObject, advanceOrbit } from '../src/game/object-bob.mjs';
import { moveSwarmAlongPath, moveSwarmWave } from '../src/game/swarm-motion.mjs';
import { roomTransitionState } from '../src/state/room-transition.mjs';
import { objectCreationState } from '../src/state/object-creation.mjs';
import { startWaveSwarm, circleSwarmLeader } from '../src/game/swarm-start.mjs';

const memory = (content) => {
  const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
  mem.gameContent = content;
  return mem;
};

test('all wave phases and every loaded swarm waypoint match without image reads', () => {
  const raw = memory(),
    mem = {
      gameContent: cartridge.gameContent,
      read16: () => assert.fail('word read'),
      read8: () => assert.fail('byte read'),
    };
  for (let phase = 0; phase < 512; phase++)
    assert.equal(tableLowByte(mem, 'color_ramp', phase), tableLowByte(raw, 'color_ramp', phase));
  const { roomData, roomLayout } = cartridge.gameContent;
  roomData.rooms.forEach((room, index) => {
    let token = roomLayout.headers[index] + 5 + room.actors.length * 6;
    for (let n = 0; n < 3; n++) token = roomListRecord(mem, token).next;
    for (let point = 0; point < room.points.length; point++)
      for (const field of ['x', 'y', 'height'])
        assert.equal(
          swarmWaypointWord(mem, token, point, field),
          swarmWaypointWord(raw, token, point, field),
        );
  });
});

test('bob, orbit and swarm motion use loaded phases through the game consumers', () => {
  const raw = memory(),
    mem = memory(cartridge.gameContent),
    read = mem.read16.bind(mem);
  mem.read16 = (at) => {
    assert.ok(at < 0x80d3d1 || at >= 0x80d5d1, 'wave image read');
    return read(at);
  };
  for (const side of [raw, mem]) {
    const state = swarmState(side);
    for (let n = 0; n < 13; n++) state.writeMember(n * 2, n * 2);
    state.swarmOriginX = 100;
    state.swarmOriginY = 200;
    state.swarmOriginHeight = 50;
    state.pathSpeedXy = 0x80;
    state.pathSpeedXyGoal = 0x7e;
    state.pathStartHeightGoal = 2;
    for (let n = 0; n < 512; n++) {
      bobObject(side, 0, false);
      bobObject(side, 2, true);
      advanceOrbit(side, 4, 0);
    }
    moveSwarmAlongPath(side);
    moveSwarmWave(side, 0, 0);
  }
  assert.deepEqual(objectTable(mem.wram), objectTable(raw.wram));
});

test('wave edits reach bobbing and target coordinates use edited room points', () => {
  const content = structuredClone(cartridge.gameContent),
    mem = memory(content);
  content.tables.find((t) => t.name === 'color_ramp').values.fill(64);
  bobObject(mem, 0, false);
  assert.equal(objectWord(mem, 'height', 0), 0x168);
  const index = content.roomData.rooms.findIndex((room) => room.points.length),
    room = content.roomData.rooms[index];
  let token = content.roomLayout.headers[index] + 5 + room.actors.length * 6;
  for (let n = 0; n < 3; n++) token = roomListRecord(mem, token).next;
  room.points[0] = [123, 456, 789];
  roomTransitionState(mem.wram).points.bank = token >>> 16;
  roomTransitionState(mem.wram).points.offset = token & 65535;
  mem.read8 = () => assert.fail('point image read');
  moveSwarmWave(mem, 1, 0);
  const state = swarmState(mem);
  assert.deepEqual(
    [state.waveTargetX, state.waveTargetY, state.waveTargetHeight],
    [492, 1824, 3156],
  );
});

test('exceptional wave and waypoint reads retain bus width, carry and pointer-bank open bus', () => {
  const reads = [],
    mem = {
      gameContent: cartridge.gameContent,
      read8: (at) => (reads.push(at), 0x12),
      read16: (at) => (reads.push(at), 0x3456),
    };
  assert.equal(tableLowByte(mem, 'color_ramp', 512), 0x56);
  assert.deepEqual(reads, [0x80d5d1]);
  for (const list of [0x902000, 0xffffff, 0x99ffff])
    for (const index of [0, 0x2000, 0xffff]) {
      reads.length = 0;
      const actual = swarmWaypointWord(mem, list, index, 'height'),
        addresses = [...reads];
      reads.length = 0;
      assert.equal(actual, swarmWaypointWord({ read8: mem.read8 }, list, index, 'height'));
      assert.deepEqual(reads, addresses);
    }
  assert.equal(swarmWaypointWord(mem, 0x902000, 0, 'height'), 0x9090);
});

test('swarm and follower creation read edited script references without source words', () => {
  const content = structuredClone(cartridge.gameContent),
    mem = memory(content),
    state = swarmState(mem),
    creation = objectCreationState(mem.wram);
  content.tables.find((t) => t.name === 'swarm_values_d260').values.fill(0);
  content.tables.find((t) => t.name === 'swarm_values_d63c').values.fill(123);
  const read = mem.read16.bind(mem);
  mem.read16 = (at) => {
    assert.ok(
      !(at >= 0x80d2dd && at < 0x80d2e7) && !(at >= 0x80d704 && at < 0x80d714),
      'script table read',
    );
    return read(at);
  };
  startWaveSwarm(mem, { mem }, 0);
  assert.equal(creation.script, 0);
  state.circleLeader = 0;
  state.circleFollowerCountdown = 1;
  state.circleFollowerIndex = 14;
  circleSwarmLeader(mem, { mem });
  assert.equal(creation.script, 123);
});
