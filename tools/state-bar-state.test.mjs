import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { detachCombat } from '../src/state/combat.mjs';
import { detachWindowsText } from '../src/state/windows-text.mjs';
import { stateBarState } from '../src/state/state-bar.mjs';
import { jakeState } from '../src/state/jake.mjs';
import { partyState } from '../src/state/party.mjs';
import { drawJakeStateBar } from '../src/game/state-bar.mjs';
import * as W from '../src/data/wram.mjs';

function fixture(maximum, current) {
  const mem = new VmMemory(cartridge.rom, undefined, null);
  detachSceneRoom(mem.wram);
  detachCombat(mem.wram);
  detachWindowsText(mem.wram);
  const state = stateBarState(mem.wram);
  state.dialogWindow = 1;
  partyState(mem).lastMember = 0;
  jakeState(mem).maxHealth = maximum;
  // The content word names actor record 33DC; the value is its count byte.
  mem.write8(0x7e33de, current);
  return { mem, wram: mem.wram, state };
}

for (const [maximum, current, entry] of [
  [40, 21, 0],
  [45, 5, 25],
  [40, 0, null],
])
  test(`state bar retains frame tiles and partial/zero value path (${maximum}/${current})`, () => {
    const side = fixture(maximum, current),
      { mem, state } = side;
    drawJakeStateBar(side);
    const tile = (offset) => mem.read16(0x7e0000 + W.WINDOW_MAP_BUFFER + offset);
    assert.equal(tile(0x7c), 0x6c04);
    assert.equal(tile(0x7a), 0x2c05);
    assert.equal(tile(0x78), 0x2c05);
    assert.equal(tile(0x76), maximum % 20 ? 0x2c06 : 0x2c04);
    assert.equal(state.value, current);
    assert.equal(state.maximumSegments, 2);
    assert.equal(state.maximumRemainder, maximum % 20);
    if (entry !== null) {
      const x = current === 21 ? 20 : 16;
      assert.equal(tile(0xa6 + x), mem.read16(0x81b026 + entry * 2));
    } else assert.equal(tile(0xb6), 0x2c07);
  });

test(`state bar keeps long row overflow and rereads overwritten health`, () => {
  const side = fixture(0, 0);
  drawJakeStateBar(side);
  // A maximum of 0 draws 65536 frame columns, which overwrite the maximum with 5; the
  // second division reads that.
  assert.equal(jakeState(side.mem).maxHealth, 5);
  assert.equal(side.state.maximumRemainder, 5);
  assert.equal(side.mem.read16(0x7f0000), 0xac05);
});
