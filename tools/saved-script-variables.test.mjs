import test from 'node:test';
import assert from 'node:assert/strict';
import { savedScriptVariables, debugRoomVariables } from '../src/state/saved-script-variables.mjs';
import { scriptVariable, storeScriptVariable } from '../src/game/script-variables.mjs';
import { detachSceneRoom, sceneRoomState } from '../src/state/scene-room.mjs';
import { blankMemory } from './state-storage-contract.mjs';
import {
  unlockDebugRoom,
  warpToDebugRoom,
  DEBUG_ROOM_ENTRY,
  debugRoomReachable,
} from '../src/browser/debug-room.mjs';
import * as W from '../src/data/wram.mjs';
import { readStateByte, readStateWord, writeStateByte } from '../src/state/objects.mjs';

test(`saved script words retain odd aliases, adjacent records and debug return state`, () => {
  const mem = blankMemory(),
    variables = savedScriptVariables(mem);
  detachSceneRoom(mem.wram);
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
  assert.throws(() => variables.clearWords((last + 1) / 2 + 1), {
    reason: 'script_variable_count',
  });
  assert.equal(mem.read8(start + last), 0);
  assert.equal(mem.read8(W.WRAM + W.JAKE_BODY), 0x98);
  mem.write16(W.WRAM + W.ROOM, 0x159);
  mem.write16(W.WRAM + W.SCENE_REQUEST, 0xffff);
  const game = { memory: mem, controlNmi: 7, nmis: 8, choosing: false };
  assert.equal(debugRoomReachable(game), true);
  unlockDebugRoom(mem.wram);
  assert.equal(scriptVariable(mem, 0x18), 0xffff);
  warpToDebugRoom(mem.wram);
  assert.equal(variables.read(0x1a), 0x159);
  assert.equal(debugRoomVariables(mem.wram).debugReturnRoom, 0x159);
  assert.equal(mem.read16(W.WRAM + W.ROOM), DEBUG_ROOM_ENTRY);
  assert.equal(debugRoomReachable(game), false);
});

test('saved script byte access wraps the full address: the bus outside work RAM only', () => {
  const calls = [],
    wram = new Uint8Array(0x20000);
  const mem = {
    wram,
    read8(at) {
      calls.push(['read', at]);
      return 0x12;
    },
    write8: (at, value) => calls.push(['write', at, value]),
  };
  // FF:FFFF lies outside work RAM (bus); the carry to 00:0000 reaches its low mirror.
  writeStateByte(wram, 0, 0x56);
  const offset = 0xffffff - W.WRAM - W.SCRIPT_VARIABLES;
  assert.equal(scriptVariable(mem, offset), 0x5612);
  storeScriptVariable(mem, offset, 0x1abcd);
  assert.equal(readStateByte(wram, 0), 0xab);
  assert.deepEqual(calls, [
    ['read', 0xffffff],
    ['write', 0xffffff, 0xcd],
  ]);
  // An even offset in the field is the named word of the scene owner.
  storeScriptVariable(mem, 4, 0x2468);
  assert.equal(sceneRoomState(wram).scriptVariables[2], 0x2468);
  assert.equal(scriptVariable(mem, 4), 0x2468);
  assert.equal(calls.length, 2);
});

test('debug room publishes the saved return, then changes the room in the owner', () => {
  const bytes = new Uint8Array(0x20000);
  bytes[W.ROOM] = 0x59;
  bytes[W.ROOM + 1] = 1;
  const raw = bytes.slice();
  warpToDebugRoom(bytes);
  assert.equal(readStateWord(bytes, W.SCRIPT_VARIABLES + 0x1a), 0x159);
  assert.equal(readStateWord(bytes, W.ROOM), DEBUG_ROOM_ENTRY);
  assert.equal(readStateWord(bytes, W.SCENE_REQUEST), W.SCENE_REQUEST_ROOM_ONLY);
  assert.deepEqual(bytes, raw);
});
