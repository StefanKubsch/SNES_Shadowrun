import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge, cartridgeMemory } from './cartridge-harness.mjs';
import { sceneTileSource } from '../src/content/scenes.mjs';
import { unpackWithState, streamOutputLength } from '../src/system/unpack.mjs';
import { toWram } from './to-wram.mjs';

test('all fixed room tiles select loaded sources and match encoded output and state', () => {
  const content = structuredClone(cartridge.gameContent);
  assert.equal(content.roomTileSources.length, 1536);
  assert.equal(content.packedStreams.size, 1789);
  for (const [index, source] of content.roomTileSources.entries())
    for (const start of [0x2000, 0xffff]) {
      const mem = cartridgeMemory(),
        raw = cartridgeMemory();
      mem.gameContent = content;
      raw.gameContent = { tables: content.tables };
      const read = mem.read8.bind(mem);
      mem.read8 = (at) => {
        assert.ok(at >= 0x7e0000 && at < 0x800000, 'encoded source read');
        return read(at);
      };
      assert.equal(sceneTileSource(mem, index * 4), sceneTileSource(raw, index * 4));
      assert.deepEqual(
        unpackWithState(mem, source, 0x7e, start, 128),
        unpackWithState(raw, source, 0x7e, start, 128),
      );
      assert.deepEqual(toWram(mem), toWram(raw));
    }
});

test('fixed source plans do not invent a header or apply to other requested lengths', () => {
  const mem = cartridgeMemory(),
    source = mem.gameContent.roomTileSources[0];
  mem.read8 = () => {
    throw Error('encoded boundary');
  };
  assert.throws(() => unpackWithState(mem, source, 0x7e, 0), /encoded boundary/);
  assert.throws(() => unpackWithState(mem, source, 0x7e, 0, 127), /encoded boundary/);
  assert.throws(() => streamOutputLength(mem, source), /encoded boundary/);
  const reads = [];
  mem.read8 = (at) => (reads.push(at), 0);
  for (const key of [1, -4, 1536 * 4, 0xffff]) {
    reads.length = 0;
    assert.equal(sceneTileSource(mem, key), 0);
    assert.deepEqual(
      reads,
      [0x8da41f + (key >>> 1), 0x8da420 + (key >>> 1)].map((at) => at & 0xffffff),
    );
  }
});
