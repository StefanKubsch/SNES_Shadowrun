import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { previewRoomKeys } from '../src/browser/save-preview.mjs';
import { endingMusic } from '../src/game/credits.mjs';
import { roomHeader } from './read-rooms.mjs';

test('all preview room identities preserve original entrance grouping without image reads', () => {
  const content = structuredClone(cartridge.gameContent),
    raw = new VmMemory(cartridge.rom, undefined, null, cartridge.present),
    keys = previewRoomKeys(content),
    byHeader = new Map(),
    byIdentity = new Map();
  keys.forEach((key, entry) => {
    const header = roomHeader((at) => raw.read8(at), entry);
    assert.equal(key === null, header === null);
    if (byHeader.has(header)) assert.equal(key, byHeader.get(header));
    if (byIdentity.has(key)) assert.equal(header, byIdentity.get(key));
    byHeader.set(header, key);
    byIdentity.set(key, header);
  });
  const memory = {
    gameContent: content,
    read8: () => {
      throw new Error('address read');
    },
  };
  assert.equal(endingMusic(memory), raw.read8(roomHeader((at) => raw.read8(at), 8) + 1));
});

test('credits and preview identities follow edits to entrances and room metadata', () => {
  const content = structuredClone(cartridge.gameContent),
    memory = {
      gameContent: content,
      read8: () => {
        throw new Error('address read');
      },
    },
    entry = content.roomData.entries[8],
    first = entry.room,
    other = (first + 1) % content.roomData.rooms.length;
  content.roomData.rooms[first].music = 37;
  assert.equal(endingMusic(memory), 37);
  entry.room = other;
  content.roomData.rooms[other].music = 81;
  assert.equal(endingMusic(memory), 81);
  assert.equal(previewRoomKeys(content)[8], other);
  entry.room = null;
  assert.equal(previewRoomKeys(content)[8], null);
});
