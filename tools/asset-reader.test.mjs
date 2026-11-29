import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createAssetReader } from '../src/browser/asset-reader.mjs';
import { loadCartridge } from '../src/data/cartridge.mjs';

test('bounded speculative downloads reconstruct the same package and reuse each request', async () => {
  let active = 0,
    peak = 0;
  const requests = new Map();
  const base = new URL('../assets/', import.meta.url);
  const reader = createAssetReader(base, async (url) => {
    active++;
    peak = Math.max(peak, active);
    const name = url.pathname.slice(base.pathname.length);
    requests.set(name, (requests.get(name) ?? 0) + 1);
    try {
      const bytes = await readFile(url);
      return { ok: true, arrayBuffer: async () => bytes };
    } finally {
      active--;
    }
  });
  const parallel = await loadCartridge(reader.read);
  const serial = await loadCartridge((name) => readFile(new URL(name, base)));
  const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
  assert.equal(hash(parallel.rom), hash(serial.rom));
  assert.equal(hash(parallel.present), hash(serial.present));
  assert.deepEqual(parallel.textEdits, serial.textEdits);
  assert.ok(peak > 1 && peak <= 6, `peak requests: ${peak}`);
  assert.ok([...requests.values()].every((count) => count === 1));
  reader.release();
  await reader.read('vm-cartridge.json');
  assert.equal(requests.get('vm-cartridge.json'), 2);
});

test('prefetch failures are reported only when their normal consumer reads them', async () => {
  const reader = createAssetReader(new URL('https://example.test/assets/'), async (url) => ({
    ok: url.pathname.endsWith('vm-cartridge.json'),
    arrayBuffer: async () =>
      new TextEncoder().encode(JSON.stringify({ raw: { file: 'vm-raw.json' } })),
  }));
  await reader.read('vm-cartridge.json');
  await assert.rejects(reader.read('vm-raw.json'), /Game data missing: vm-raw.json/);
});
