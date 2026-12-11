import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { detachMatrix, matrixState } from '../src/state/matrix.mjs';
import { detachSceneRoom, sceneRoomState } from '../src/state/scene-room.mjs';
import { detachObjectStorage, setObjectWord } from '../src/state/objects.mjs';
import { partyState } from '../src/state/party.mjs';
import { matrixEntryState } from '../src/state/matrix-entry.mjs';
import { enterMatrix } from '../src/game/matrix-enter.mjs';
import { runnerState } from '../src/state/runners.mjs';
import * as W from '../src/data/wram.mjs';
import * as R from '../src/data/runners.mjs';

const fixture = () => {
  const mem = new VmMemory(cartridge.rom, undefined, null);
  detachMatrix(mem.wram);
  detachSceneRoom(mem.wram);
  detachObjectStorage(mem.wram);
  const a = { mem, dataBank: 0x80 },
    party = partyState(mem);
  for (let i = 0; i <= R.RUNNER_LAST_INDEX / 2; i++) party.member(i).number = 0x7777;
  [0xab12, 0x3456, 0xcd34, 0xef56, 0x1234].forEach((v, i) => mem.write16Bank0(i * 2, v));
  mem.write8(0xa5, 0x99);
  mem.write16(W.WRAM + W.DECKER_RECORD, 0x5555);
  mem.write8(W.WRAM + W.DECKER_HEALTH, 0x66);
  const readWord = mem.read16.bind(mem),
    readByte = mem.read8.bind(mem);
  mem.read16 = (at) => {
    if (
      at >= 0x800000 + R.RUNNER_OBJECT_NUMBERS &&
      at <= 0x800000 + R.RUNNER_OBJECT_NUMBERS + R.RUNNER_LAST_INDEX
    )
      return at === 0x800000 + R.RUNNER_OBJECT_NUMBERS ? 0x1234 : 0x7777;
    if (at === 0x800000 + R.RUNNER_RECORD_POINTERS) return 0x9000;
    return readWord(at);
  };
  mem.read8 = (at) =>
    at === 0x800000 + R.RUNNER_RECORD_BANKS
      ? 0x7f
      : at === 0x7f9000 + R.RECORD_COMPUTER
        ? 0x42
        : readByte(at);
  return { mem, a, party, state: matrixEntryState(mem, a) };
};
test('matrix entry retains byte copies and captured runner versus live party arguments', () => {
  const { mem, a, party } = fixture();
  party.member(0).number = 0x5678;
  party.member(0).slot = 0;
  setObjectWord(mem, 'record', 0, 0xffff);
  mem.write8(W.WRAM + W.RECORD_COUNT + 0xffff, 0x71);
  const read = mem.read8;
  mem.read8 = (at) => {
    if (at === 0x7f9000 + R.RECORD_COMPUTER) mem.write16Bank0(8, 0x5678);
    return read(at);
  };
  enterMatrix(mem, a);
  assert.equal(mem.read16(W.WRAM + W.SCENE_REQUEST), W.SCENE_REQUEST_MATRIX);
  assert.equal(mem.read16(W.WRAM + W.ROOM), 0x3456);
  assert.equal(mem.read8(W.WRAM + W.DECKER_MEMORY), 0x40);
  assert.equal(mem.read8(W.WRAM + W.MATRIX_MESSAGES), 0x56);
  assert.equal(mem.read8(W.WRAM + W.MATRIX_SYSTEM), 0x12);
  assert.equal(mem.read8(W.WRAM + W.MATRIX_EXTRA_NODES), 0x34);
  assert.equal(mem.read8(W.WRAM + W.DECKER_COMPUTER_SKILL), 0x42);
  assert.equal(mem.read8(W.WRAM + W.DECKER_HEALTH), 0x71);
  assert.equal(mem.read16(W.WRAM + W.DECKER_RECORD), 0xffff);
  assert.equal(mem.read8(0xa5), 0x99);
});
test('matrix entry misses and zero records retain existing decker health', () => {
  for (const miss of ['runner', 'party', 'record']) {
    const { mem, a, party } = fixture();
    if (miss === 'runner') mem.write16Bank0(8, 0x9999);
    if (miss === 'record') {
      party.member(0).number = 0x1234;
      party.member(0).slot = 0;
      setObjectWord(mem, 'record', 0, 0);
    }
    enterMatrix(mem, a);
    assert.equal(mem.read8(W.WRAM + W.DECKER_HEALTH), 0x66);
    assert.equal(mem.read16(W.WRAM + W.DECKER_RECORD), 0x5555);
    assert.equal(mem.read16(W.WRAM + W.ROOM), 0x3456);
    if (miss !== 'runner') assert.equal(mem.read8(W.WRAM + W.DECKER_COMPUTER_SKILL), 0x42);
  }
});
// The caller arguments are object work words (step 271) and the published fields are
// named owner fields (step 272); a failing banked read of the runner record table
// stands for a failure after the argument copies.
test('matrix entry publishes earlier writes before a read failure into the named owners', () => {
  const { mem, a, state } = fixture();
  const view = matrixEntryState(mem, { mem: null, dataBank: 0x81 });
  view.requestMatrix();
  view.memory = 0x1234;
  assert.equal(sceneRoomState(mem.wram).request[0], W.SCENE_REQUEST_MATRIX);
  assert.equal(matrixState(mem.wram).deckerMemory[0], 0x34);
  assert.equal(matrixEntryState(mem, a), state);
  const read = mem.read8;
  mem.read8 = (at) => {
    if (at === 0x800000 + R.RUNNER_RECORD_BANKS) throw new Error('runner record');
    return read(at);
  };
  assert.throws(() => enterMatrix(mem, a), /runner record/);
  assert.equal(mem.read16(W.WRAM + W.ROOM), 0x3456);
  assert.equal(mem.read8(W.WRAM + W.DECKER_MEMORY), 0x40);
  assert.equal(mem.read8(W.WRAM + W.MATRIX_MESSAGES), 0x56);
  assert.equal(mem.read16(W.WRAM + W.DECKER_RECORD), 0x5555);
});
// Step 483: with loaded runners the record pointer holds the decker's runner reference, and
// the computer skill comes from the runner's named stats.
test('matrix entry reads the decker runner computer skill from its named stats', () => {
  const mem = new VmMemory(cartridge.rom, undefined, null);
  mem.gameContent = cartridge.gameContent;
  detachMatrix(mem.wram);
  detachSceneRoom(mem.wram);
  detachObjectStorage(mem.wram);
  const a = { mem, dataBank: 0x80 },
    rows = cartridge.gameContent.runnerRows,
    index = rows.findIndex((_, n) => runnerState(mem, n).stats.skills.computer !== 0);
  assert.ok(index > 0);
  runnerState(mem, index).stats.skills.computer = 0x2a;
  for (let i = 0; i <= R.RUNNER_LAST_INDEX / 2; i++) partyState(mem).member(i).number = 0x7777;
  mem.write16Bank0(8, rows[index].object);
  mem.read8 = () => assert.fail('runner record image read');
  enterMatrix(mem, a);
  assert.equal(matrixState(mem.wram).computerSkill[0], 0x2a);
});
