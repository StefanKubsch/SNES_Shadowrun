import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge, readAsset } from './cartridge-harness.mjs';
import { loadCartridge } from '../src/data/cartridge.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { selectionStep } from '../src/content/room-facing.mjs';

test('all selection directions return shared worker records without image reads', () => {
  const content = structuredClone(cartridge.gameContent),
    mem = { gameContent: content, read8: () => assert.fail('image read') },
    raw = new VmMemory(cartridge.rom, undefined, null);
  assert.equal(content.selectionSteps.length, 8);
  for (let direction = 0; direction < 8; direction++) {
    const actual = selectionStep(mem, direction);
    assert.equal(actual, content.selectionSteps[direction]);
    assert.equal(selectionStep(mem, direction), actual);
    assert.deepEqual(actual, {
      x: raw.read16(0x80bbfa + direction * 2),
      y: raw.read16(0x80bc0a + direction * 2),
    });
  }
});

test('selection asset edits are prepared as unsigned records before worker cloning', async () => {
  const loaded = await loadCartridge(async (name) => {
    const bytes = await readAsset(name);
    if (name !== 'vm-tables.json') return bytes;
    const asset = JSON.parse(new TextDecoder().decode(bytes));
    asset.tables.find((row) => row.name === 'selection_steps_x').values[0] = -7;
    asset.tables.find((row) => row.name === 'selection_steps_y').values[0] = 0;
    return new TextEncoder().encode(JSON.stringify(asset));
  });
  const content = structuredClone(loaded.gameContent);
  assert.deepEqual(selectionStep({ gameContent: content }, 0), { x: 0xfff9, y: 0 });
  assert.notDeepEqual(content.selectionSteps[0], cartridge.gameContent.selectionSteps[0]);
});

test('exceptional selection indices retain per-axis lazy byte reads and failures', () => {
  for (const direction of [-1, 0.5, 8, 0xffff, '1']) {
    const reads = [],
      mem = {
        gameContent: cartridge.gameContent,
        read8(at) {
          reads.push(at);
          return at & 255;
        },
      },
      step = selectionStep(mem, direction),
      x = (0x80bbfa + direction * 2) & 0xffffff,
      y = (0x80bc0a + direction * 2) & 0xffffff;
    assert.deepEqual(reads, []);
    assert.equal(step.y, (y & 255) | (((y + 1) & 255) << 8));
    assert.deepEqual(reads, [y, (y + 1) & 0xffffff]);
    mem.read8 = (at) => {
      reads.push(at);
      throw Error('axis absent');
    };
    assert.throws(() => step.x, /axis absent/);
    assert.deepEqual(reads, [y, (y + 1) & 0xffffff, x]);
  }
});
