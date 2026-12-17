import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { PACK_MAGIC, buildPack } from './pack-standalone.mjs';

const ROOT = resolve(import.meta.dirname, '..');
// Index field sizes of tools/pack-standalone.mjs.
const COUNT_BYTES = 4,
  PATH_LENGTH_BYTES = 2,
  FIELD_BYTES = 4;

function readIndex(pack) {
  let at = PACK_MAGIC.length;
  const count = pack.readUInt32LE(at),
    entries = new Map();
  at += COUNT_BYTES;
  for (let i = 0; i < count; i++) {
    const length = pack.readUInt16LE(at);
    at += PATH_LENGTH_BYTES;
    const name = pack.toString('utf8', at, at + length);
    at += length;
    entries.set(name, {
      offset: pack.readUInt32LE(at),
      compressed: pack.readUInt32LE(at + FIELD_BYTES),
      size: pack.readUInt32LE(at + 2 * FIELD_BYTES),
    });
    at += 3 * FIELD_BYTES;
  }
  return { entries, data: at };
}

test('the standalone pack holds the game and host files without the Tribute soundtrack', async () => {
  const { pack, files } = await buildPack(ROOT);
  assert.equal(pack.toString('latin1', 0, PACK_MAGIC.length), PACK_MAGIC);
  const { entries, data } = readIndex(pack);
  assert.equal(entries.size, files);
  for (const name of [
    'standalone/js/main.mjs',
    'standalone/js/prelude.js',
    'src/browser/game-worker.mjs',
    'src/browser/pvm-20m2e-bezel.png',
    'assets/scripts.json',
  ])
    assert.ok(entries.has(name), name);
  const tribute = [...entries.keys()].filter((name) =>
    /(^|\/)tribute[-./]|soundtrack-player/i.test(name),
  );
  assert.deepEqual(tribute, [], 'the Tribute soundtrack stays out (user, 2026-12-17)');
  // The production stubs replace the soundtrack modules, as in the web edition.
  const read = (name) => {
    const { offset, compressed, size } = entries.get(name),
      bytes = inflateRawSync(pack.subarray(data + offset, data + offset + compressed));
    assert.equal(bytes.length, size, name);
    return bytes;
  };
  assert.deepEqual(
    read('src/browser/soundtrack-ui.mjs'),
    await readFile(resolve(ROOT, 'tools/web-production/soundtrack-ui.mjs')),
  );
  assert.deepEqual(
    read('standalone/js/main.mjs'),
    await readFile(resolve(ROOT, 'standalone/js/main.mjs')),
  );
});
