import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { detachWindowsText } from '../src/state/windows-text.mjs';
import { detachCombat } from '../src/state/combat.mjs';
import { partyResourcesState } from '../src/state/party-resources.mjs';
import { learnedSpellState } from '../src/state/learned-spells.mjs';
import { memberMenuState } from '../src/state/member-menu.mjs';
import { windowManagerState } from '../src/state/windows.mjs';
import { noticeState } from '../src/state/notices.mjs';
import { workspaceMemory } from '../src/state/workspace.mjs';
import { addKarma, addNuyen, addMemberMagicPoints, learnSpell } from '../src/game/party-funds.mjs';
import { spendMagicPointsSequence } from '../src/game/magic-points.mjs';

for (const detached of [false, true]) {
  const memory = () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) {
      detachSceneRoom(mem.wram);
      detachWindowsText(mem.wram);
      detachCombat(mem.wram);
    }
    return mem;
  };
  test(`party rewards retain saturation, word/byte wrapping and spell terminators (${detached})`, () => {
    const mem = memory(),
      state = partyResourcesState(mem),
      spells = learnedSpellState(mem);
    state.karma = 0xffff;
    addKarma(mem, 2);
    assert.equal(state.karma, 1);
    state.fundsLow = 0xffff;
    state.fundsHigh = 2;
    addNuyen(mem, 3);
    assert.deepEqual([state.fundsLow, state.fundsHigh], [2, 3]);
    state.fundsLow = 0xfffe;
    state.fundsHigh = 0xffff;
    addNuyen(mem, 2);
    assert.deepEqual([state.fundsLow, state.fundsHigh], [0xffff, 0xffff]);
    const menu = memberMenuState(mem);
    menu.runnerIndex = 1;
    menu.resources.magicPoints = 0xfe;
    addMemberMagicPoints(mem, 0x103);
    assert.equal(menu.resources.magicPoints, 1);
    spells.writeSpell(0, 9);
    spells.writeSpell(2, 0);
    spells.writeSpell(4, 0x1234);
    learnSpell(mem, 9);
    assert.equal(spells.readSpell(4), 0x1234);
    learnSpell(mem, 10);
    assert.deepEqual([0, 2, 4].map(spells.readSpell), [9, 10, 0]);
  });

  test(`magic spending reads only the low cost byte and keeps notice argument order (${detached})`, () => {
    const mem = memory(),
      state = partyResourcesState(mem),
      menu = memberMenuState(mem);
    menu.runnerIndex = 1;
    menu.resources.magicPoints = 5;
    state.result = 0x1003;
    const paid = spendMagicPointsSequence({ a: { mem } }, {});
    paid.next().value();
    assert.equal(menu.resources.magicPoints, 2);
    assert.equal(state.result, 0xffff);
    assert.equal(paid.next().done, true);
    state.result = 0x1006;
    const failed = spendMagicPointsSequence({ a: { mem } }, {});
    failed.next().value();
    assert.equal(menu.resources.magicPoints, 2);
    const raw = workspaceMemory(mem.wram),
      opening = windowManagerState(raw).opening,
      notice = noticeState(raw);
    assert.deepEqual(
      ['left', 'top', 'columns', 'rows', 'attributes'].map((name) => opening[name]),
      [11, 20, 19, 3, 0],
    );
    assert.equal(notice.textNumber, 1);
    assert.equal(notice.frames, 60);
    assert.equal(state.result, 11);
    failed.return();
  });
}
