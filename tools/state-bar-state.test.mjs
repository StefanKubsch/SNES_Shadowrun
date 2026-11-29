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
import { WRDIVL, WRDIVB, RDDIVL, RDMPYL } from '../src/constants/hardware-registers.mjs';
import * as W from '../src/data/wram.mjs';

function fixture(detached, maximum, current) {
  const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
  if (detached) {
    detachSceneRoom(mem.wram);
    detachCombat(mem.wram);
    detachWindowsText(mem.wram);
  }
  const state = stateBarState(mem.wram),
    read = mem.read8.bind(mem),
    dividends = [],
    reads = [];
  mem.read8 = (at) => (at === 0x8db8d2 ? 0 : at === 0x8db8d3 ? 0x50 : read(at));
  state.dialogWindow = 1;
  partyState(mem).lastMember = 0;
  jakeState(mem).maxHealth = maximum;
  mem.write8(0x7e5002, current);
  let dividend = 0,
    quotient = 0,
    remainder = 0;
  const port = {
    write(at, value, width, site) {
      if (at === WRDIVL) {
        assert.equal(width, 2);
        dividend = value;
        dividends.push(value);
      } else {
        assert.equal(at, WRDIVB);
        assert.equal(value, 20);
        assert.equal(width, 1);
        quotient = Math.floor(dividend / value);
        remainder = dividend % value;
      }
      assert.ok(site);
    },
    read(at, width, site) {
      assert.equal(width, 2);
      reads.push(site);
      if (at === RDDIVL) return quotient;
      assert.equal(at, RDMPYL);
      return remainder;
    },
  };
  return { mem, wram: mem.wram, state, port, dividends, reads };
}

for (const detached of [false, true]) {
  for (const [maximum, current, entry] of [
    [40, 21, 0],
    [45, 5, 25],
    [40, 0, null],
  ])
    test(`state bar retains frame tiles and partial/zero value path (${detached}, ${maximum}/${current})`, () => {
      const side = fixture(detached, maximum, current),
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
      assert.deepEqual(side.dividends, [maximum, maximum, current + (maximum % 20 ? 9 : 19)]);
      assert.deepEqual(side.reads.slice(0, 5), [0x81af56, 0x81af73, 0x81afc9, 0x81afce, 0x81afec]);
    });

  test(`state bar keeps long row overflow and rereads overwritten health (${detached})`, () => {
    const side = fixture(detached, 0, 0);
    drawJakeStateBar(side);
    assert.equal(side.dividends[0], 0);
    assert.equal(side.dividends[1], 5);
    assert.equal(side.mem.read16(0x7f0000), 0xac05);
  });
}
