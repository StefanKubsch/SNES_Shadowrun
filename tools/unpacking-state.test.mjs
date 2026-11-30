import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { detachCameraMaps } from '../src/state/camera-maps.mjs';
import { detachWindowsText } from '../src/state/windows-text.mjs';
import { unpackingState } from '../src/state/unpacking.mjs';
import {
  unpackLong,
  unpackStream,
  UNPACK_7E,
  UNPACK_7F,
  UNPACK_FIXED_7E,
} from '../src/system/unpack.mjs';
import { lzBits, lzEncode } from '../src/data/lz.mjs';
import { romOffset } from '../src/data/rom-bytes.mjs';

const bitsFor = lzBits((n) => cartridge.rom[romOffset(0x80a033 + n)]);
const putStream = (mem, at, data, length = data.length, tokens = [[data.length]]) => {
  const encoded = lzEncode(data, tokens, bitsFor),
    bytes = [length & 255, length >>> 8, ...encoded, 0, 0];
  bytes.forEach((v, i) => mem.write8(at + i, v));
};
for (const detached of [false, true]) {
  const fixture = () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) {
      detachCameraMaps(mem.wram);
      detachWindowsText(mem.wram);
    }
    return { mem, state: unpackingState(mem.wram) };
  };
  test(
    'long unpacking keeps bank words, run overrun and literal word carry (' + detached + ')',
    () => {
      const { mem, state } = fixture();
      putStream(mem, 0x7f8000, Uint8Array.of(0x11, 0x22, 0x33), 1);
      assert.deepEqual(unpackLong(mem, 0x8000, 0xab7f, 0xffff, UNPACK_7E), {
        length: 1,
        sourceEnd: 2,
        outputEnd: 7,
      });
      assert.deepEqual(
        [mem.read8(0x7effff), mem.read8(0x7f0000), mem.read8(0x7e0001)],
        [0x11, 0x22, 0x33],
      );
      assert.deepEqual(
        [
          state.limit,
          state.start,
          state.cursor,
          state.source,
          state.sourceBankWord,
          state.bitStream,
          state.literal,
          state.count,
          state.lastRun,
          state.literalWords,
          state.bitsLeft,
          state.bits,
        ],
        [1, 0xffff, 2, 0x8000, 0xab7f, 9, 7, 3, 3, 0, 13, 0],
      );
      assert.equal(unpackingState(mem.wram), state);
      // Publication occurs after output, even when the output overlaps these fields.
      unpackLong(mem, 0x8000, 0xab7f, 0xdb, UNPACK_7E);
      assert.equal(mem.read16Bank0(0xdb), 1);
      assert.equal(mem.read16Bank0(0xdd), 0xdb);
    },
  );
  test(
    'reference copies wrap within their output bank and retain final cursors (' + detached + ')',
    () => {
      const { mem, state } = fixture(),
        data = Uint8Array.from({ length: 12 }, (_, i) => (i % 3) + 1);
      putStream(mem, 0x7f8000, data, data.length, [[3], [0, 9]]);
      assert.deepEqual(unpackLong(mem, 0x8000, 0x7f, 0xfffe, UNPACK_7E), {
        length: 12,
        sourceEnd: 7,
        outputEnd: 10,
      });
      assert.deepEqual(
        Array.from({ length: 12 }, (_, i) => mem.read8(0x7e0000 + ((0xfffe + i) & 0xffff))),
        [...data],
      );
      assert.equal(state.lastRun, 8);
      assert.equal(state.count, 12);
      assert.equal(state.cursor, 10);
    },
  );
  test(
    'translated streams replace the whole bank word, fixed lengths override headers and stream calls leave results alone (' +
      detached +
      ')',
    () => {
      const { mem, state } = fixture();
      putStream(mem, 0x7f8000, Uint8Array.of(0x11));
      putStream(mem, 0x7f8100, Uint8Array.of(0x22));
      mem.packedTextSnapshot = { sources: new Map([[0x7f8100, 0x7f8000]]) };
      unpackLong(mem, 0x8100, 0xab7f, 0x4000, UNPACK_7E);
      assert.equal(mem.read8(0x7e4000), 0x11);
      assert.equal(state.source, 0x8000);
      assert.equal(state.sourceBankWord, 0x7f);
      unpackLong(mem, 0x8100, 0xab7f, 0x4000, UNPACK_7F);
      assert.equal(mem.read8(0x7f4000), 0x22);
      assert.equal(state.source, 0x8100);
      assert.equal(state.sourceBankWord, 0xab7f);
      const data = Uint8Array.from({ length: 128 }, (_, i) => i);
      putStream(mem, 0x7f8000, data, 1);
      unpackLong(mem, 0x8000, 0x7f, 0x4000, UNPACK_FIXED_7E);
      assert.equal(state.limit, 128);
      assert.equal(state.count, 128);
      assert.equal(mem.read8(0x7e407f), 127);
      state.limit = 0x1234;
      unpackStream(mem, 0x7f8100, 0x5000);
      assert.equal(state.limit, 0x1234);
      assert.equal(mem.read8(0x7e5000), 0);
    },
  );
  test(
    'unpack failures retain output bytes already written without publishing final results (' +
      detached +
      ')',
    () => {
      const { mem, state } = fixture();
      putStream(mem, 0x7f8000, Uint8Array.of(0x11, 0x22, 0x33));
      state.limit = 0x1234;
      state.sourceBankWord = 0xabcd;
      state.literalWords = 0x5678;
      const write = mem.write8.bind(mem);
      mem.write8 = (at, v) => {
        if (at === 0x7e4001) throw new Error('output');
        write(at, v);
      };
      assert.throws(() => unpackLong(mem, 0x8000, 0x7f, 0x4000, UNPACK_7E), /output/);
      assert.equal(mem.read8(0x7e4000), 0x11);
      assert.deepEqual(
        [state.limit, state.sourceBankWord, state.literalWords],
        [0x1234, 0xabcd, 0x5678],
      );
    },
  );
}
