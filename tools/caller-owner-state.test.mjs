import test from 'node:test';
import assert from 'node:assert/strict';
import { detachObjectWork, objectWork } from '../src/state/object-work.mjs';
import { detachScratchSlots } from '../src/state/scratch-slots.mjs';
import { mainMenuState } from '../src/state/main-menu.mjs';
import { memberMenuState } from '../src/state/member-menu.mjs';
import { partyResourcesState } from '../src/state/party-resources.mjs';
import { partyDisplayState } from '../src/state/party-display.mjs';
import { combatQueryState } from '../src/state/combat-query.mjs';
import { savedServiceState } from '../src/state/saved-services.mjs';
import { decimalTextState } from '../src/state/decimal-text.mjs';
import { stateBarState } from '../src/state/state-bar.mjs';
import { actionMenuState } from '../src/state/action-menu.mjs';
import { learnedSpellState } from '../src/state/learned-spells.mjs';
import { blankMemory } from './state-storage-contract.mjs';

test(`menu, combat and text callers retain shared words and byte publications`, () => {
  const mem = blankMemory(),
    main = mainMenuState(mem),
    member = memberMenuState(mem),
    resources = partyResourcesState(mem),
    party = partyDisplayState(mem),
    combat = combatQueryState(mem.wram),
    saved = savedServiceState(mem.wram),
    decimal = decimalTextState(mem.wram),
    bar = stateBarState(mem.wram),
    action = actionMenuState(mem),
    spells = learnedSpellState(mem.wram);
  // Build views first; existing menus must follow owners installed later.
  detachObjectWork(mem.wram);
  detachScratchSlots(mem.wram);
  main.argument = 0x1abcd;
  assert.equal(member.argument, 0xabcd);
  assert.equal(combat.result, 0xabcd);
  assert.equal(saved.payment, 0xabcd);
  assert.equal(resources.cost, 0xcd);
  resources.cost = 0x12;
  assert.equal(main.argument, 0xab12);
  decimal.low = 0x3456;
  assert.equal(main.value, 0x3456);
  assert.equal(saved.holder, 0x3456);
  decimal.lastDigit = 0x78;
  assert.equal(main.value, 0x3478);
  // The state bar value is the count byte of an actor record (byte 2 of the record).
  mem.write8(0x7e33de, 0x78);
  assert.equal(bar.readValue(0x33dc), 0x78);
  // The combat query's distance words are its own service words (step 264).
  combat.memberDistance = 0x1357;
  assert.equal(combat.memberDistance, 0x1357);
  assert.equal(decimal.remainderLow, 0);
  assert.equal(bar.maximumSegments, 0);
  combat.nearestDistance = 0x2468;
  assert.equal(combat.nearestDistance, 0x2468);
  assert.equal(decimal.digitOffset, 0);
  assert.equal(bar.maximumRemainder, 0);
  combat.nearestMember = 0x369c;
  assert.equal(bar.value, 0x369c);
  main.list = 0x55aa;
  assert.equal(party.maximumMagic, 0x55aa);
  main.listBank = 0x66bb;
  assert.equal(party.name, 0x66bb);
  party.member = 0x77cc;
  assert.equal(spells.window, 0x77cc);
  action.accepted = 0x88dd;
  action.window = 0x99ee;
  assert.equal(mem.read16Bank0(0x65), 0x88dd);
  assert.equal(mem.read16Bank0(0x68), 0x99ee);
  assert.equal(objectWork(mem.wram).kind[0], 0xab12);
  assert.equal(mem.wram[0], 0);
  assert.equal(mem.wram[2], 0);
  assert.equal(mem.wram[0x65], 0);
});
