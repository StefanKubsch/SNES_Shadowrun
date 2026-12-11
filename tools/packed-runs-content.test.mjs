import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge, cartridgeMemory } from './cartridge-harness.mjs';
import {
  unpackWithState,
  unpackLong,
  UNPACK_7E,
  streamOutputLength,
  unpackEncoded,
} from '../src/system/unpack.mjs';
import { toWram } from './to-wram.mjs';
import { unpackingState } from '../src/state/unpacking.mjs';
import { lzBits, lzDecode, lzEncode } from '../src/data/lz.mjs';
import { preparePackedRuns } from '../src/data/packed-runs.mjs';
import { SNAPSHOT_SOURCES } from '../src/data/packed-text-edits.mjs';

const rawMemory = () => {
  const mem = cartridgeMemory();
  mem.gameContent = { tables: cartridge.gameContent.tables };
  return mem;
};
const noImage = (mem) => {
  const read = mem.read8.bind(mem);
  mem.read8 = (at) => {
    assert.ok(at >= 0x7e0000 && at < 0x800000, 'packed image read');
    return read(at);
  };
};

test('all loaded packed runs retain output and diagnostics at regular and wrapping destinations', () => {
  const content = structuredClone(cartridge.gameContent);
  assert.equal([...content.packedStreams.values()].filter((plan) => plan.hasHeader).length, 253);
  for (const [source, plan] of [...content.packedStreams].filter(([, plan]) => plan.hasHeader))
    for (const start of [0x2000, 0xffff]) {
      const raw = rawMemory(),
        mem = cartridgeMemory();
      mem.gameContent = content;
      noImage(mem);
      assert.equal(streamOutputLength(mem, source), plan.state.limit);
      assert.deepEqual(
        unpackWithState(mem, source, 0x7e, start),
        unpackWithState(raw, source, 0x7e, start),
        source.toString(16),
      );
      assert.deepEqual(toWram(mem), toWram(raw), source.toString(16));
    }
});

test('loaded literal edits and reference copies are authoritative without their image', () => {
  const mem = cartridgeMemory();
  mem.gameContent = structuredClone(cartridge.gameContent);
  const [source, plan] = [...mem.gameContent.packedStreams].find(([, plan]) =>
    plan.runs.some(Array.isArray),
  );
  plan.runs[0][0] ^= 255;
  noImage(mem);
  unpackWithState(mem, source, 0x7f, 0x1000);
  assert.equal(mem.read8(0x7f1000), plan.runs[0][0]);
});

test('loaded output failure retains its prefix and leaves unpacking publication untouched', () => {
  const [source] = cartridge.gameContent.packedStreams.keys();
  const raw = rawMemory(),
    mem = cartridgeMemory();
  for (const side of [raw, mem]) {
    const write = side.write8.bind(side);
    let writes = 0;
    side.write8 = (at, value) => {
      if (++writes === 4) throw Error('output failure');
      write(at, value);
    };
    unpackingState(side.wram).count = 123;
    assert.throws(
      () => unpackLong(side, source & 65535, source >>> 16, 0x2000, UNPACK_7E),
      /output failure/,
    );
    assert.equal(unpackingState(side.wram).count, 123);
  }
  assert.deepEqual(toWram(mem), toWram(raw));
});

test('snapshot payloads exclude encoded word-fetch margins and exist only for snapshot sources', () => {
  const raw = rawMemory(),
    bits = lzBits((n) => raw.read8(0x80a033 + n)),
    kept = [...cartridge.gameContent.packedStreams].filter(([, plan]) => plan.encoded);
  assert.deepEqual(new Set(kept.map(([source]) => source)), SNAPSHOT_SOURCES);
  for (const [source, plan] of kept) {
    const found = lzDecode((n) => raw.read8(source + 2 + n), raw.read16(source), bits);
    assert.deepEqual(
      plan.encoded,
      Uint8Array.from({ length: found.byteLength + 2 }, (_, n) => raw.read8(source + n)),
    );
  }
});

test('packed source preparation publishes completed runs directly and keeps failure prefixes', () => {
  const data = new TextEncoder().encode('ABCABCABCZ'),
    tables = cartridge.gameContent.tables,
    widths = tables.find((row) => row.name === 'lz_bit_lengths').values,
    encoded = Uint8Array.from([
      data.length,
      0,
      ...lzEncode(
        data,
        [[3], [0, 6], [1]],
        lzBits((n) => widths[n]),
      ),
    ]),
    source = 0x908000,
    read = (at) => encoded[at - source] ?? 0,
    plan = preparePackedRuns(read, tables, [source]).get(source);
  assert.deepEqual(plan.runs, [data.slice(0, 3), [0, 6], data.slice(9)]);
  for (const failAt of [null, 5]) {
    const ram = new Uint8Array(65536),
      events = [];
    let writes = 0;
    const mem = {
      gameContent: { tables },
      read8: (at) => (at >>> 16 === 0x7e ? ram[at & 65535] : read(at)),
      write8: (at, value) => {
        if (++writes === failAt) throw Error('output failure');
        ram[at & 65535] = value;
      },
    };
    const decode = () =>
      unpackEncoded(mem, source, 0x7e, 0, null, (position, bytes) => {
        events.push([position, bytes, writes]);
        assert.deepEqual(ram.slice(0, writes), data.slice(0, writes));
      });
    if (failAt) {
      assert.throws(decode, /output failure/);
      assert.deepEqual(events, [[null, 3, 3]]);
      assert.deepEqual(ram.slice(0, 4), data.slice(0, 4));
    } else {
      assert.deepEqual(decode(), plan.state);
      assert.deepEqual(events, [
        [null, 3, 3],
        [0, 6, 9],
        [null, 1, 10],
      ]);
    }
  }
});
