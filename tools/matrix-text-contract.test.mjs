import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { encodeMatrixText } from '../src/data/matrix-texts.mjs';
import { readMatrixTexts } from './read-matrix-texts.mjs';
import { typeText } from '../src/matrix/matrix-text.mjs';
import { rom, DialogTestMemory } from './task-native-dialog-harness.mjs';
import { cpuToOffset } from './rom.mjs';
import { readStateWord } from '../src/state/objects.mjs';

const asset = JSON.parse(readFileSync('assets/vm-matrix-texts.json'));
// The BG3 tile word of each character and the row the typed characters gather in
// (src/matrix/matrix-text.mjs).
const CHARACTER_TILES = 0x7effc0,
  TEXT_ROW = 0x7f015a;

// Synthetic text and font isolate the bounds of the lifted writer 81:B2D1
// (src/matrix/matrix-text.mjs, typeText). Its register-level reference, which these
// cases compared with the original instructions, was retired on 2026-11-25 when the
// golden trace matrix covered the lifted path (docs/STATE-MODEL-REBUILD.md).
function writer(bytes, columns = 32) {
  const wram = new Uint8Array(0x20000);
  wram.set(bytes, 0x6000);
  const memory = new DialogTestMemory(wram);
  for (const [at, value] of [
    [0x34, 0x6000],
    [0x36, 0x7e],
    [0x170e, 1],
    [0x1354, 1],
    [0x1350, 2],
    [0x1342, columns],
    [0x134c, 9],
  ])
    memory.write16(at, value);
  for (let c = 0x20; c <= 0x7e; c++) memory.write16(CHARACTER_TILES + 2 * c, c);
  const m = { mem: memory, wram: memory.wram };
  return {
    // One call of the writer; true once the last text has ended and the ring is empty.
    step() {
      return !typeText(m);
    },
    word(at) {
      return readStateWord(wram, at);
    },
  };
}

test('all 22 matrix identities reconstruct their original bytes, including wait operands and list pointers', () => {
  assert.equal(asset.texts.length, 22);
  assert.deepEqual(
    readMatrixTexts((a) => rom[cpuToOffset(a, rom.length)]),
    {
      lists: asset.lists,
      texts: asset.texts,
    },
  );
  for (const { address, text } of asset.texts) {
    const start = parseInt(address.replace(':', ''), 16);
    const bytes = encodeMatrixText(text);
    assert.deepEqual(
      bytes,
      Array.from(
        rom.subarray(cpuToOffset(start, rom.length), cpuToOffset(start, rom.length) + bytes.length),
      ),
    );
  }
});

test('matrix glyph lookup folds lowercase and maps many printable ASCII characters to the cursor tile', () => {
  const streams = JSON.parse(readFileSync('assets/vm-lz.json')).streams;
  const font = streams.find((s) => s.address === '85:FD38');
  const words = font.words
    .join(' ')
    .split(/\s+/)
    .map((s) => parseInt(s, 16));
  const glyph = (c) => words[c.charCodeAt(0) - 0x20];
  assert.equal(words.length, 160);
  for (let c = 0x41; c <= 0x5a; c++) assert.equal(words[c - 0x20], words[c + 0x20 - 0x20]);
  for (const c of '"#$%&\'()*+,/;<=>@[]^_`{|}~') assert.equal(glyph(c), 2, c);
  assert.equal(glyph(' '), 0);
  assert.equal(glyph('!'), 1);
  assert.equal(glyph('?'), 0x10);
  assert.equal(glyph('\\'), 0x2b);
  assert.equal(words[0x7f - 0x20], 2);
});

test('29 characters preserve the right margin; 30 skip a row at newline and 31 spill in either mode', () => {
  for (const columns of [16, 32]) {
    for (const count of [29, 30, 31]) {
      const w = writer([...Array(count).fill(0x41), 4, 0], columns);
      w.step();
      if (columns === 16) {
        // No NMI is run here. Inspect the second queued DMA destination;
        // the writer itself never wraps or changes to the next row.
        w.step();
        assert.equal(w.word(0x1748), 16);
        assert.equal(w.word(0x114c), 0x12);
        assert.equal(w.word(0x1146), (count - 16) * 2);
      } else {
        assert.equal(w.word(0x1748), 8);
        assert.equal(w.word(0x1144), 2);
        assert.equal(w.word(0x113e), count * 2);
      }
      assert.equal(w.word(TEXT_ROW - 0x7e0000), 0x2041);
      assert.equal(
        w.word(0x1350),
        count === 29 ? 0x22 : 0x42,
        'newline derives its row from the advanced cursor, not the start of the text',
      );
    }
  }
});

test('terminating a partial text batch loses its DMA; an explicit newline flushes it', () => {
  const bare = writer([0x41, 0x42, 0]);
  assert.equal(bare.step(), true);
  assert.equal(bare.word(0x1748), 0);
  assert.equal(bare.word(0x1344), 4);
  assert.equal(bare.word(0x1350), 4);
  const flushed = writer([0x41, 0x42, 4, 0]);
  assert.equal(flushed.step(), false);
  assert.equal(flushed.word(0x1748), 8);
  assert.equal(flushed.word(0x113e), 4);
  assert.equal(flushed.word(0x1354), 3);
});

test('palette commands continue the batch; wait and back commands yield, with no left-edge guard', () => {
  const w = writer([3, 0x41, 5, 2, 6, 0]);
  w.step();
  assert.equal(w.word(TEXT_ROW - 0x7e0000), 0x2841);
  assert.equal(w.word(0x1354), 2);
  assert.equal(w.word(0x1350), 3);
  assert.equal(w.word(0x34), 0x6004);
  w.step();
  assert.equal(w.word(0x1354), 1);
  w.step();
  assert.equal(w.word(0x1350), 2);
  const underflow = writer([6, 0]);
  underflow.step();
  assert.equal(underflow.word(0x1350), 1);
});

test('wait zero is a 65536-call delay, not no delay; unsupported commands remain frontiers', () => {
  const w = writer([5, 0, 0]);
  w.step();
  assert.equal(w.word(0x1354), 0);
  w.step();
  assert.equal(w.word(0x1354), 0xffff);
  assert.equal(w.word(0x34), 0x6002);
  for (const command of [7, 31])
    assert.throws(
      () => writer([command, 0]).step(),
      (error) =>
        error.taskBoundary &&
        error.reason === 'matrix_text_command_frontier' &&
        error.command === command,
    );
});
