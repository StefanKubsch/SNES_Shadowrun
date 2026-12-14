import test from 'node:test';
import assert from 'node:assert/strict';
import { screenEffectRequests } from '../src/platform/colour-requests.mjs';
import { scriptState } from '../src/state/scripts.mjs';
import { paletteState } from '../src/platform/palette-state.mjs';
import { scriptStateWrite } from './script-state-fields.mjs';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { COLOUR_REQUEST, COLOUR_PHASE, FIGHT_LIST, WRAM } from './original-wram.mjs';
import { fightState } from '../src/state/fight.mjs';
import { paletteBuffers } from '../src/platform/palette-buffers.mjs';
import { readdirSync, readFileSync } from 'node:fs';

for (const [name, reads, expected] of [
  ['flash', 0, () => 1],
  ['greyRamp', 0, () => 2],
  ['redRamp', 0, () => 4],
  ['selectFlash', 1, (old) => (old & 0xfffc) | 1],
  ['selectGreyRamp', 1, (old) => (old & 0xfffc) | 2],
  ['resetEffect', 1, (old) => old | 0x8000],
]) {
  test(`screen ${name} preserves every retained bit and its read/write count`, () => {
    let value = 0,
      readCount = 0,
      writeCount = 0;
    const screen = Object.defineProperty(Object.create(screenEffectRequests), 'colourRequest', {
      get() {
        readCount++;
        return value;
      },
      set(next) {
        writeCount++;
        value = next & 0xffff;
      },
    });
    for (let old = 0; old <= 0xffff; old++) {
      value = old;
      readCount = 0;
      writeCount = 0;
      screen[name]();
      assert.equal(value, expected(old));
      assert.equal(readCount, reads);
      assert.equal(writeCount, 1);
    }
  });
}

test('script screen requests use one shared prototype and the live palette field', () => {
  const a = new VmMemory(cartridge.rom, undefined, null),
    b = new VmMemory(cartridge.rom, undefined, null);
  const first = scriptState(a),
    second = scriptState(b);
  assert.equal(Object.getPrototypeOf(first.screen), screenEffectRequests);
  assert.equal(Object.getPrototypeOf(second.screen), screenEffectRequests);
  assert.equal(scriptState(a), first);
  assert.deepEqual(Object.keys(first.screen), ['colourRequest']);
  first.screen.redRamp();
  first.screen.selectFlash();
  assert.equal(paletteState(a.wram).colourRequest, 5);
  assert.equal(paletteState(b.wram).colourRequest, 0);
  paletteState(a.wram).colourRequest = 0x1234;
  first.screen.resetEffect();
  assert.equal(paletteState(a.wram).colourRequest, 0x9234);
});

test('generated scripts contain named screen requests while unknown writes stay literal', () => {
  const root = new URL('../src/scripts/', import.meta.url);
  for (const file of readdirSync(root).filter((name) => /^scripts-.*\.mjs$/.test(name)))
    assert.doesNotMatch(readFileSync(new URL(file, root), 'utf8'), /screen\.colourRequest/);
  assert.equal(scriptStateWrite(COLOUR_REQUEST, 2, '1'), 'state.screen.flash();');
  assert.equal(scriptStateWrite(COLOUR_REQUEST, 2, '5'), 'state.screen.colourRequest = 5;');
});

test('script requests, fight overflows and byte edits share the platform effect fields', () => {
  const mem = new VmMemory(cartridge.rom, undefined, null),
    script = scriptState(mem),
    fight = fightState(mem),
    state = paletteState(mem.wram),
    buffers = paletteBuffers(mem.wram),
    requestOffset = COLOUR_REQUEST - FIGHT_LIST;
  fight.writeObject(requestOffset, 0xa5a5);
  script.screen.selectGreyRamp();
  assert.equal(fight.readObject(requestOffset), 0xa5a6);
  assert.equal(state.colourRequest, 0xa5a6);
  fight.writeObject(requestOffset + 1, 0x1234);
  assert.deepEqual([state.colourRequest, state.colourPhase], [0x34a6, 0x12]);
  script.screen.resetEffect();
  assert.equal(buffers.colourRequest[0], 0xb4a6);
  mem.write16(WRAM + COLOUR_PHASE, 0xabcd);
  assert.equal(state.colourPhase, 0xabcd);
  assert.equal(mem.read16(WRAM + COLOUR_REQUEST), 0xb4a6);
  assert.deepEqual([...mem.wram.slice(COLOUR_REQUEST, COLOUR_PHASE + 2)], [0, 0, 0, 0]);
});
