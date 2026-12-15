// The product keeps only its recorded original-form cartridge bytes
// (assets/vm-original-bytes.json, docs/READABLE-GAME.md steps 430 and 452).
import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge, productCartridge, readAsset } from './cartridge-harness.mjs';
import { loadFullCartridge } from './full-cartridge.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { ORIGINAL_BYTES_FILE } from '../src/data/original-bytes.mjs';
import { romOffset, requireRomAddress } from '../src/data/rom-bytes.mjs';
import { defaultEquipment, runnerNameForObject } from '../src/content/runners.mjs';
import { actorRecordReference } from '../src/content/actors.mjs';

const asset = JSON.parse(new TextDecoder().decode(await readAsset(ORIGINAL_BYTES_FILE)));

test('the recorded original bytes match the placed image and are all the product keeps', async () => {
  let count = 0;
  for (const run of asset.runs) {
    const offset = romOffset(requireRomAddress(run.address));
    run.hex.match(/../g).forEach((pair, n) => {
      assert.equal(cartridge.rom[offset + n], parseInt(pair, 16), run.address);
      assert.equal(productCartridge.rom.get(offset + n), parseInt(pair, 16));
      count++;
    });
  }
  assert.equal(productCartridge.rom.size, count);
  // The loader builds no cartridge image: its rom is the same map.
  const loaded = await loadFullCartridge(readAsset, undefined, { originalOnly: true });
  assert.deepEqual(loaded.rom, productCartridge.rom);
  assert.equal(loaded.present, undefined);
});

test('other cartridge reads of the product report rom_byte_absent', () => {
  const mem = new VmMemory(productCartridge.rom, undefined, null);
  assert.throws(() => mem.read8(0x808000), /rom_byte_absent/);
  assert.equal(mem.read8(0x81d694), cartridge.rom[romOffset(0x81d694)]);
});

test('unequipping past the runner rows reads its default row on the product view', () => {
  const product = new VmMemory(productCartridge.rom, undefined, null),
    full = new VmMemory(cartridge.rom, undefined, null);
  product.gameContent = full.gameContent = cartridge.gameContent;
  assert.deepEqual(defaultEquipment(product, 13), defaultEquipment(full, 13));
});

test('a runner glove name without a matching row stays absent, as in the full package', () => {
  for (const { rom } of [productCartridge, cartridge]) {
    const mem = new VmMemory(rom, undefined, null);
    mem.gameContent = cartridge.gameContent;
    assert.throws(() => runnerNameForObject(mem, 0xfffe), /rom_byte_absent/);
  }
});

test('the no-actor record word of spell learning reads its original bytes on the product view', () => {
  // Script 1F7 asks for the state property of actor FFFF (user recording 2026-12-15).
  const product = new VmMemory(productCartridge.rom, undefined, null),
    full = new VmMemory(cartridge.rom, undefined, null);
  product.gameContent = full.gameContent = cartridge.gameContent;
  assert.equal(actorRecordReference(product, 0xffff), actorRecordReference(full, 0xffff));
});
