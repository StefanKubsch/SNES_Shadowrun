// Step 486: each named native text is the reference of its original text id.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { NATIVE_TEXT } from '../src/data/native-texts.mjs';
import { textId } from '../src/content/texts.mjs';

const ORIGINAL_IDS = {
  exit: 0x7088,
  saveGame1: 0x7411,
  saveGame2: 0x7419,
  saveBlocked: 0x7058,
  mark: 0x7074,
  previous: 0x7077,
  more: 0x707a,
  blank: 0x707d,
  yes: 0x714d,
  no: 0x7150,
  talk: 0x708c,
  pickUp: 0x70c5,
  buy: 0x70d1,
  give: 0x70d4,
  examine: 0x70d9,
  use: 0x70e3,
  open: 0x70e6,
  close: 0x70f1,
  target: 0x70fd,
  moveTo: 0x7103,
  castSpell: 0x7109,
  slash: 0x7110,
  money: 0x7113,
  karma: 0x7117,
  insufficient: 0x711b,
  weapon: 0x7125,
  none: 0x712e,
  blankField: 0x707f,
  armour: 0x70b6,
  spell: 0x7484,
  hours: 0x742f,
  lastHour: 0x7446,
  partyStatus: 0x74f9,
  attributes: 0x7490,
  skills: 0x70bb,
  spells: 0x709d,
  headComputer: 0x749f,
  datajack: 0x05b9,
  dermalArmour: 0x7497,
  skillsoft: 0x74a7,
  wiredReflexes: 0x74af,
  harmlessWarning: 0x74ba,
  harmlessPenalty: 0x74d2,
  spellNotice: 0x7479,
  weaponNotice: 0x753e,
};

test('named native texts are the references of their original text ids', () => {
  const mem = { gameContent: cartridge.gameContent };
  assert.deepEqual(Object.keys(NATIVE_TEXT).sort(), Object.keys(ORIGINAL_IDS).sort());
  for (const [name, reference] of Object.entries(NATIVE_TEXT)) {
    assert.ok(reference >= 1 && reference <= cartridge.gameContent.texts.length, name);
    assert.equal(textId(mem, reference), ORIGINAL_IDS[name], name);
  }
});
