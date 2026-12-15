// Block 346 (docs/READABLE-GAME.md, phase 4 text-content): Matrix text codes, the IC
// template and the message lists come from the loaded Matrix texts. This compares them
// with the original image and pins the reads of cursors and indices outside them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge, readAsset } from './cartridge-harness.mjs';
import { loadFullCartridge } from './full-cartridge.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import {
  matrixIcTemplateWord,
  matrixMessages,
  matrixTextAddress,
  matrixTextCursor,
  matrixCursorCode,
  matrixNextCursor,
} from '../src/content/matrix.mjs';
import { MATRIX_TEXT, MATRIX_TEXTS, MATRIX_END } from '../src/data/matrix-texts.mjs';

// Step 481: codes are read through the published cursor of an address; since 2026-12-15 a
// code is a byte, so the last code needs no byte after MATRIX_END.
const matrixTextCode = (mem, at) =>
  matrixCursorCode(mem, (at & 0xff0000) | matrixTextCursor(mem, at));
// Step 484: list entries name their text by cursor; the image entries hold addresses.
const cursors = (mem, entries) =>
  [...entries].map(({ text, bankWord }) => ({
    text: matrixTextCursor(mem, ((bankWord & 0xff) << 16) | text),
    bankWord,
  }));
const memory = (gameContent) => {
  const mem = new VmMemory(cartridge.rom, undefined, null);
  mem.gameContent = gameContent ?? null;
  return mem;
};
const recorder = () => {
  const reads = [];
  return { reads, mem: { read8: (at) => (reads.push(at), at & 0xff) } };
};

test('every Matrix text code, template word and message list matches without image reads', () => {
  const raw = memory(),
    mem = memory(structuredClone(cartridge.gameContent));
  mem.read8 = () => assert.fail('Matrix image read');
  for (let at = MATRIX_TEXTS; at < MATRIX_END; at++)
    assert.equal(matrixTextCode(mem, at), raw.read8(at), at.toString(16));
  for (let n = 0; n < 16; n += 2)
    assert.equal(matrixIcTemplateWord(mem, n), matrixIcTemplateWord(raw, n));
  for (let n = 0; n < 6; n++)
    assert.deepEqual([...matrixMessages(mem, n)], cursors(mem, matrixMessages(raw, n)));
});

test('cursors outside the loaded texts and indices past the lists read the original places', () => {
  const { reads, mem } = recorder();
  mem.gameContent = cartridge.gameContent;
  matrixTextCode(mem, MATRIX_END - 1);
  matrixTextCode(mem, 0x7f0140);
  assert.deepEqual(reads, [0x7f0140]);
  reads.length = 0;
  const entries = matrixMessages(mem, 6);
  entries.next();
  assert.deepEqual(
    reads,
    [0x81c521, 0x81c522, 0x812221, 0x812222, 0x812222, 0x812223, 0x812224, 0x812225],
  );
});

test('without loaded texts the readers keep the original reads and carry', () => {
  const { reads, mem } = recorder();
  matrixIcTemplateWord(mem, 2);
  matrixTextCode(mem, 0x81ffff);
  assert.deepEqual(reads, [0x81c60f, 0x81c610, 0x81ffff]);
});

test('loading compiles edited Matrix text and queue references before worker cloning', async () => {
  const edited = await loadFullCartridge(async (name) => {
    const bytes = await readAsset(name);
    if (name !== 'vm-matrix-texts.json') return bytes;
    const asset = JSON.parse(new TextDecoder().decode(bytes));
    asset.texts[0].text = asset.texts[0].text.replace(/[A-Z]/, 'Z');
    asset.lists[0][0] = asset.texts[1].address;
    return new TextEncoder().encode(JSON.stringify(asset));
  });
  const raw = new VmMemory(edited.rom, undefined, null),
    mem = memory(structuredClone(edited.gameContent));
  assert.equal(mem.gameContent.matrixTexts, undefined);
  assert.notDeepEqual(mem.gameContent.matrixContent, cartridge.gameContent.matrixContent);
  mem.read8 = () => assert.fail('compiled Matrix image read');
  for (let at = MATRIX_TEXTS; at < MATRIX_END; at++)
    assert.equal(matrixTextCode(mem, at), raw.read8(at));
  for (let n = 0; n < 6; n++)
    assert.deepEqual([...matrixMessages(mem, n)], cursors(mem, matrixMessages(raw, n)));
  // Direct decoded edits reach the consumer without running the source encoder.
  const row = mem.gameContent.matrixContent.texts[0];
  row.codes[0] = 0;
  row.codes[1] = 255;
  assert.equal(matrixTextCode(mem, row.start), 0);
  assert.equal(matrixTextCode(mem, row.start + 1), 255);
});

test('text cursors name a loaded text and position and round-trip every address', () => {
  const mem = memory(structuredClone(cartridge.gameContent)),
    texts = mem.gameContent.matrixContent.texts,
    bank = MATRIX_TEXTS >>> 16;
  for (let at = MATRIX_TEXTS; at <= MATRIX_END; at++) {
    const cursor = matrixTextCursor(mem, at);
    assert.ok(cursor < 0x8000);
    assert.equal(matrixTextAddress(mem, (bank << 16) | cursor), at);
  }
  // A text's end is the next text's start; the last text's end stays in the last text.
  assert.equal(matrixTextCursor(mem, texts[1].start), 2 << 10);
  assert.equal(matrixTextCursor(mem, MATRIX_END), (texts.length << 10) | texts.at(-1).codes.length);
  // The IC count text in WRAM and other banks keep their address.
  assert.equal(matrixTextCursor(mem, 0x7e1234), 0x1234);
  assert.equal(matrixTextAddress(mem, 0x7e0811), 0x7e0811);
  assert.equal(matrixTextAddress(mem, 0x81c5d1), 0x81c5d1);
  // Stepping a cursor names the next address, across text ends too.
  for (let at = MATRIX_TEXTS; at < MATRIX_END; at++)
    assert.equal(
      matrixTextAddress(
        mem,
        (bank << 16) | matrixNextCursor(mem, (bank << 16) | matrixTextCursor(mem, at)),
      ),
      at + 1,
    );
  // Block 477: a message list's bank word carries its next byte above the bank; the
  // cursor ignores it, so queued list texts publish their index too.
  for (let n = 0; n < 6; n++)
    for (const { text, bankWord } of matrixMessages(mem, n))
      assert.equal(
        matrixTextCursor(mem, (bankWord << 16) | text),
        matrixTextCursor(mem, ((bankWord & 0xff) << 16) | text),
      );
  assert.equal(matrixTextCursor(mem, 0x2a000000 | texts[1].start), 2 << 10);
});

// Step 485: the natives queue their texts by index; each names its original address.
test('named Matrix texts start at the original addresses of their natives', () => {
  const texts = cartridge.gameContent.matrixContent.texts,
    original = {
      attacked: 0x81c5c0,
      combat: 0x81c5d2,
      combatWon: 0x81c5e6,
      combatLost: 0x81c5fb,
      jackedOut: 0x81c61c,
      greeting: 0x81c62e,
      transfer: 0x81c642,
      phonebook: 0x81c658,
      dataReceived: 0x81c66f,
      programModified: 0x81c681,
      guardDestroyed: 0x81c696,
      linesOpened: 0x81c6b1,
      password: 0x81c6c3,
      outOfStorage: 0x81c6d8,
    };
  assert.deepEqual(Object.keys(MATRIX_TEXT), Object.keys(original));
  for (const [name, index] of Object.entries(MATRIX_TEXT))
    assert.equal(texts[index - 1].start, original[name], name);
});
