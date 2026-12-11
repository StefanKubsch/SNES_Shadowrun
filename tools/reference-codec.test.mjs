import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import {
  decodeReference,
  encodeReference,
  referenceCodec,
} from '../src/content/reference-codec.mjs';
import { pictureReference, pictureWord } from '../src/content/pictures.mjs';

// Every 16-bit word keeps one meaning: encoding is a permutation of the word space.
function assertPermutation(codec) {
  const seen = new Uint8Array(0x10000);
  for (let word = 0; word <= 0xffff; word++) {
    const reference = encodeReference(codec, word);
    assert.equal(seen[reference], 0, `reference ${reference} taken twice`);
    seen[reference] = 1;
    assert.equal(decodeReference(codec, reference), word);
  }
}

test('record words take their index and colliding words swap in order', () => {
  // Record words 3, 9000 and 1 take indices 1 to 3; words 1 and 3 are indices as well.
  const codec = referenceCodec([3, 0x9000, 1]);
  assert.equal(encodeReference(codec, 3), 1);
  assert.equal(encodeReference(codec, 0x9000), 2);
  assert.equal(encodeReference(codec, 1), 3);
  // Word 2 is an index without a record word: it takes the first record word that is
  // no index (0x9000).
  assert.equal(encodeReference(codec, 2), 0x9000);
  assert.equal(encodeReference(codec, 0), 0);
  assert.equal(encodeReference(codec, 0xffff), 0xffff);
  assertPermutation(codec);
  // Each pair swaps back, so one map serves both directions. Words 2 and 9000 with
  // indices 1 and 2 form a cycle (2 -> 1 -> 9000 -> 2), which keeps two maps.
  assert.equal(codec.decode, codec.encode);
  const cycle = referenceCodec([2, 0x9000]);
  assert.notEqual(cycle.decode, cycle.encode);
  assertPermutation(cycle);
  assert.equal(encodeReference(undefined, 7), 7);
  assert.equal(decodeReference(undefined, 7), 7);
});

test('codecs whose swaps undo themselves share one map, and cloning keeps the sharing', () => {
  // Record words above every index: each word and its index swap places.
  const codec = referenceCodec([0x8000, 0x9000]);
  assert.equal(codec.decode, codec.encode);
  assert.equal(decodeReference(codec, 1), 0x8000);
  assert.equal(decodeReference(codec, 0x8000), 1);
  assertPermutation(codec);
  const { roomLayout, streamReferences } = structuredClone(cartridge.gameContent);
  for (const shared of [
    roomLayout.references,
    roomLayout.boxes,
    roomLayout.cursors,
    streamReferences,
  ])
    assert.equal(shared.decode, shared.encode);
});

test('loaded picture start and layout words name the picture index', () => {
  const mem = structuredClone({ gameContent: cartridge.gameContent }),
    word = (address) => address & (address >>> 16 === 0x9b ? 0x7fff : 0xffff);
  mem.gameContent.pictures.forEach((record, n) => {
    assert.equal(pictureReference(mem, 'starts', word(record.address)), n + 1);
    assert.equal(pictureReference(mem, 'layouts', word(record.layout)), n + 1);
    assert.equal(pictureWord(mem, 'starts', n + 1), word(record.address));
    assert.equal(pictureWord(mem, 'layouts', n + 1), word(record.layout));
  });
  assert.equal(pictureReference(mem, 'starts', 0), 0);
  assert.equal(pictureReference(mem, 'starts', 0xffff), 0xffff);
  assertPermutation(mem.gameContent.pictureReferences.starts);
  assertPermutation(mem.gameContent.pictureReferences.layouts);
});

test('camera box pointers keep their bank: equal words in two banks name distinct rooms', () => {
  const { boxes, cameras } = cartridge.gameContent.roomLayout,
    seen = new Set();
  cameras.forEach((camera, n) => {
    const reference = encodeReference(boxes, camera - 1);
    assert.equal(reference, (camera & ~0xffff) | (n + 1));
    assert.equal(decodeReference(boxes, reference), camera - 1);
    seen.add(reference);
  });
  assert.equal(seen.size, cameras.length);
  // An index-form long that names no room's camera swaps with a camera pointer.
  const n = 0,
    bank = cameras[n] & ~0xffff,
    other = (bank ^ 0x10000) | (n + 1);
  if (!boxes.encode.has(other)) assert.equal(encodeReference(boxes, other), other);
  const index = bank | (n + 1);
  assert.equal(decodeReference(boxes, encodeReference(boxes, index)), index);
  assert.notEqual(encodeReference(boxes, index), index);
});
