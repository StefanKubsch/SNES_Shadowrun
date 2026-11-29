import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { detachCombat } from '../src/state/combat.mjs';
import { detachObjectStorage } from '../src/state/objects.mjs';
import { gameStartupState } from '../src/state/game-start.mjs';
import { partyState } from '../src/state/party.mjs';
import { jakeState } from '../src/state/jake.mjs';
import { gameStartSequence } from '../src/game/game-start.mjs';
import { TEXT_NONE } from '../src/data/native-member-spell-menu.mjs';
import * as W from '../src/data/wram.mjs';

for (const detached of [false, true])
  test(`new-game setup retains clear boundaries, initial choice and late room resets (${detached})`, () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) {
      detachSceneRoom(mem.wram);
      detachCombat(mem.wram);
      detachObjectStorage(mem.wram);
    }
    const state = gameStartupState(mem.wram);
    mem.write8(W.WRAM + W.SCRIPT_VARIABLES - 1, 0x12);
    mem.write8(W.WRAM + W.SCRIPT_VARIABLES + 64, 0x34);
    for (let i = 0; i < 64; i++) mem.write8(W.WRAM + W.SCRIPT_VARIABLES + i, 0x56);
    state.clearScriptVariables(32);
    assert.equal(mem.read8(W.WRAM + W.SCRIPT_VARIABLES - 1), 0x12);
    assert.equal(mem.read8(W.WRAM + W.SCRIPT_VARIABLES + 64), 0x34);
    for (let i = 0; i < 64; i++) assert.equal(mem.read8(W.WRAM + W.SCRIPT_VARIABLES + i), 0);
    state.choice = 0xffff;
    state.room.reload = 7;
    state.room.exit = 8;
    jakeState(mem).unidentifiedAttribute = 0xa5;
    const sequence = gameStartSequence({ a: { mem } }, {});
    state.choice = 0;
    sequence.next().value();
    assert.equal(state.topicsStart, 0xffff);
    assert.equal(state.room.storyStage, 1);
    assert.equal(partyState(mem).lastMember, -1);
    assert.equal(state.resources.fundsLow, 0);
    assert.equal(state.resources.fundsHigh, 0);
    assert.equal(state.resources.karma, 0);
    assert.equal(state.selectedSpellScript, 0);
    assert.equal(state.selectedSpellName, TEXT_NONE);
    assert.equal(jakeState(mem).unidentifiedAttribute, 0xa5);
    assert.equal(state.room.reload, 7);
    assert.equal(state.room.exit, 8);
    sequence.return();
  });
