import test from 'node:test';
import assert from 'node:assert/strict';
import { savedScriptVariables } from '../src/state/saved-script-variables.mjs';
import { scriptVariable, storeScriptVariable } from '../src/game/script-variables.mjs';
import { workspaceMemory } from '../src/state/workspace.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { blankMemory } from './state-storage-contract.mjs';
import {
  unlockDebugRoom,
  warpToDebugRoom,
  DEBUG_ROOM_ENTRY,
  debugRoomReachable,
} from '../src/browser/debug-room.mjs';
import * as W from '../src/data/wram.mjs';

for (const detached of [false, true])
  test(`saved script words retain odd aliases, adjacent records and debug return state (${detached})`, () => {
    const mem = blankMemory(),
      variables = savedScriptVariables(mem);
    if (detached) detachSceneRoom(mem.wram);
    const start = W.WRAM + W.SCRIPT_VARIABLES;
    mem.write16(start, 0x1234);
    mem.write16(start + 2, 0x5678);
    assert.equal(scriptVariable(mem, 1), 0x7812);
    storeScriptVariable(mem, 1, 0xabcd);
    assert.equal(mem.read16(start), 0xcd34);
    assert.equal(mem.read16(start + 2), 0x56ab);
    const last = W.JAKE_BODY - W.SCRIPT_VARIABLES - 1;
    variables.write(last, 0x9876);
    assert.equal(mem.read8(W.WRAM + W.JAKE_BODY), 0x98);
    variables.clearWords((last + 1) / 2);
    assert.equal(mem.read8(start + last), 0);
    assert.equal(mem.read8(W.WRAM + W.JAKE_BODY), 0x98);
    mem.write16(W.WRAM + W.ROOM, 0x159);
    mem.write16(W.WRAM + W.SCENE_REQUEST, 0xffff);
    const game = { memory: mem, controlNmi: 7, nmis: 8, choosing: false };
    assert.equal(debugRoomReachable(game), true);
    unlockDebugRoom(mem.wram);
    assert.equal(scriptVariable(mem, 0x18), 0xffff);
    warpToDebugRoom(mem.wram);
    assert.equal(variables.debugReturnRoom, 0x159);
    assert.equal(savedScriptVariables(workspaceMemory(mem.wram)).debugReturnRoom, 0x159);
    assert.equal(mem.read16(W.WRAM + W.ROOM), DEBUG_ROOM_ENTRY);
    assert.equal(debugRoomReachable(game), false);
  });

test('saved script byte access wraps the full address and retains a low write on failure', () => {
  const values = new Map([
      [0xffffff, 0x12],
      [0, 0x34],
    ]),
    calls = [];
  let fail = false;
  const mem = {
    read8(at) {
      calls.push(['read', at]);
      const value = values.get(at);
      if (at === 0xffffff) values.set(0, 0x56);
      return value;
    },
    write8(at, value) {
      calls.push(['write', at, value]);
      if (fail && at === 0) throw new Error('high byte failed');
      values.set(at, value);
    },
  };
  const offset = 0xffffff - W.WRAM - W.SCRIPT_VARIABLES;
  assert.equal(scriptVariable(mem, offset), 0x5612);
  fail = true;
  assert.throws(() => storeScriptVariable(mem, offset, 0x1abcd), /high byte failed/);
  assert.equal(values.get(0xffffff), 0xcd);
  assert.equal(values.get(0), 0x56);
  assert.deepEqual(calls, [
    ['read', 0xffffff],
    ['read', 0],
    ['write', 0xffffff, 0xcd],
    ['write', 0, 0xab],
  ]);
});

test('debug room publishes the saved return before room changes and stops on a failed room write', () => {
  const bytes = new Uint8Array(0x20000),
    writes = [];
  bytes[W.ROOM] = 0x59;
  bytes[W.ROOM + 1] = 1;
  const wram = new Proxy(bytes, {
    set(target, property, value) {
      const at = Number(property);
      writes.push([at, value]);
      if (at === W.ROOM + 1) throw new Error('room high byte failed');
      target[property] = value;
      return true;
    },
  });
  assert.throws(() => warpToDebugRoom(wram), /room high byte failed/);
  assert.deepEqual(writes, [
    [W.SCRIPT_VARIABLES + 0x1a, 0x59],
    [W.SCRIPT_VARIABLES + 0x1b, 1],
    [W.ROOM, DEBUG_ROOM_ENTRY],
    [W.ROOM + 1, 0],
  ]);
  assert.equal(bytes[W.ROOM], DEBUG_ROOM_ENTRY);
  assert.equal(bytes[W.SCENE_REQUEST], 0);
});
