import { readStateByte } from '../src/state/objects.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { partyResourcesState } from '../src/state/party-resources.mjs';
import { scriptServiceState } from '../src/state/script-services.mjs';
import { detachFrontend } from '../src/state/frontend.mjs';
import { detachCombat } from '../src/state/combat.mjs';
import { frameJobsState } from '../src/state/frame-jobs.mjs';
import {
  scriptVariable,
  storeScriptVariable,
  setVariableBits,
  keepVariableBits,
} from '../src/game/script-variables.mjs';
import {
  padHeld,
  padPressed,
  playerObject,
  gloveScreenX,
  gloveScreenY,
} from '../src/game/script-queries.mjs';
import { payNuyen, setActorStateHolder } from '../src/game/script-records.mjs';
import * as W from '../src/data/wram.mjs';

test(`script queries share live input, player, targets and frame coordinates`, () => {
  const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
  const state = scriptServiceState(mem);
  detachFrontend(mem.wram);
  detachSceneRoom(mem.wram);
  detachCombat(mem.wram);
  for (const [at, value] of [
    [W.PAD_HELD, 0x1234],
    [W.PAD_PRESSED, 0x5678],
    [W.PLAYER_OBJECT, 0xfffe],
    [W.GLOVE_TARGET_TAG, 0xabcd],
    [W.GLOVE_TARGET_OBJECT, 0x4321],
  ])
    mem.write16(W.WRAM + at, value);
  assert.deepEqual(
    [state.held, state.pressed, state.player, state.targetTag, state.targetObject],
    [0x1234, 0x5678, 0xfffe, 0xabcd, 0x4321],
  );
  const jobs = frameJobsState(mem.wram);
  mem.write16(W.WRAM + W.GLOVE_SCREEN_X, 0xab00);
  mem.write16(W.WRAM + W.GLOVE_SCREEN_Y, 0xcd00);
  jobs.gloveX = 0x76;
  jobs.gloveY = 0x98;
  assert.deepEqual(
    [state.gloveX, state.gloveY, gloveScreenX(mem), gloveScreenY(mem)],
    [0x76, 0x98, 0x76, 0x98],
  );
  mem.read16 = () => assert.fail('script queries read their owners, not the bus');
  assert.deepEqual([state.targetTag, state.targetObject], [0xabcd, 0x4321]);
});

test(`script services retain carried variable bytes and owner-backed queries`, () => {
  const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
  detachSceneRoom(mem.wram);
  const writes = [],
    write = mem.write8.bind(mem);
  mem.write8 = (at, value) => {
    writes.push([at, value]);
    write(at, value);
  };
  // Offset FFFF carries from bank 7E to 7F:3BBA, work RAM bytes through the boundary.
  storeScriptVariable(mem, 0xffff, 0x1234);
  assert.deepEqual(writes, []);
  assert.deepEqual(
    [readStateByte(mem.wram, 0x13bba), readStateByte(mem.wram, 0x13bbb)],
    [0x34, 0x12],
  );
  assert.equal(scriptVariable(mem, 0xffff), 0x1234);
  setVariableBits(mem, 0xffff, 0x8001);
  keepVariableBits(mem, 0xffff, 0x80ff);
  assert.equal(scriptVariable(mem, 0xffff), 0x8035);
  detachFrontend(mem.wram);
  detachCombat(mem.wram);
  for (const [at, value] of [
    [W.PAD_HELD, 0x1234],
    [W.PAD_PRESSED, 0x2345],
    [W.PLAYER_OBJECT, 0x3456],
    [W.GLOVE_SCREEN_X - 1, 0x4567],
    [W.GLOVE_SCREEN_Y - 1, 0x5678],
  ])
    mem.write16(W.WRAM + at, value);
  mem.read16 = () => assert.fail('script queries read their owners, not the bus');
  assert.deepEqual(
    [padHeld(mem), padPressed(mem), playerObject(mem), gloveScreenX(mem), gloveScreenY(mem)],
    [0x1234, 0x2345, 0x3456, 0x45, 0x56],
  );
});

test(`payments borrow once and actor holder stores retain zero-record and long carry`, () => {
  const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
  detachSceneRoom(mem.wram);
  const state = partyResourcesState(mem);
  state.fundsLow = 1;
  state.fundsHigh = 0;
  assert.equal(payNuyen(mem.wram, 2), false);
  assert.deepEqual([state.fundsLow, state.fundsHigh], [1, 0]);
  state.fundsHigh = 1;
  assert.equal(payNuyen(mem.wram, 2), true);
  assert.deepEqual([state.fundsLow, state.fundsHigh], [0xffff, 0]);
  let record = 0;
  const read = mem.read8.bind(mem);
  mem.read8 = (at) => (at === 0x8db020 ? record & 0xff : at === 0x8db021 ? record >>> 8 : read(at));
  mem.write16(0x7e0003, 0x5678);
  setActorStateHolder(mem, 0, 0x1234);
  assert.equal(mem.read16(0x7e0003), 0x5678);
  record = 0xffff;
  setActorStateHolder(mem, 0, 0x1234);
  assert.equal(mem.read16(0x7f0002), 0x1234);
});
