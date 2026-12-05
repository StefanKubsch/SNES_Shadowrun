import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import {
  kindActionList,
  actionHeader,
  actionDirection,
  actionWord,
  selectedAction,
} from '../src/content/actions.mjs';

test('all loaded action lists, named headers and directions match original bytes', () => {
  const raw = new VmMemory(cartridge.rom, undefined, null, cartridge.present),
    mem = {
      gameContent: structuredClone(cartridge.gameContent),
      read8: () => {
        throw new Error('address read');
      },
    };
  const { blocks, kinds } = mem.gameContent.actionData,
    tokens = mem.gameContent.actionLayout;
  kinds.forEach((list, kind) => {
    assert.equal(kindActionList(mem, kind), kindActionList(raw, kind));
    if (list === null) return;
    blocks[list].actions.forEach((_, selection) => {
      const actual = selectedAction(mem, kind, selection).read(),
        expected = selectedAction(raw, kind, selection).read();
      assert.equal(actual.entry, expected.entry);
      assert.equal(actual.token, expected.token);
      assert.equal(actual.directions, expected.directions);
      for (const field of ['speed', 'frameCount', 'palette', 'height'])
        assert.equal(actual.header[field], expected.header[field]);
      assert.deepEqual(actual.header.box, [...expected.header.box]);
    });
  });
  blocks.forEach((block, index) => {
    const token = tokens[index] & 0xffff;
    if (!block.actions) {
      const record = actionHeader(mem, token),
        at = tokens[index];
      assert.equal(record.speed, raw.read8(at));
      assert.equal(record.frameCount, raw.read8(at + 1));
      assert.equal(record.palette, raw.read8(at + 2));
      assert.deepEqual(
        record.box,
        [3, 4, 5, 6].map((n) => raw.read8(at + n)),
      );
      assert.equal(record.height, raw.read8(at + 7));
      for (let d = 0; d < 8; d++)
        assert.equal(actionDirection(mem, token + 8, d), raw.read8(at + 8 + d));
    }
  });
});

test('exceptional action cursors retain byte order, bank carries and open bus', () => {
  const reads = [],
    mem = {
      gameContent: cartridge.gameContent,
      read8: (at) => {
        reads.push(at);
        return at & 255;
      },
    },
    raw = { read8: mem.read8 };
  for (const token of [0, 0x7000, 0xffff]) {
    reads.length = 0;
    const actual = actionWord(mem, token, 1),
      addresses = [...reads];
    reads.length = 0;
    assert.equal(actual, actionWord(raw, token, 1));
    assert.deepEqual(reads, addresses);
  }
  // Collision headers read the actual bytes even at an open-bus address.
  reads.length = 0;
  assert.equal(actionHeader(mem, 0x4400, false).speed, 0);
  assert.deepEqual(reads, [0x8c4400]);
  assert.equal(actionHeader(mem, 0x4400).speed, 0x8c);
});

test('edited action fields use their own content identity with a shared image', () => {
  const gameContent = structuredClone(cartridge.gameContent),
    index = gameContent.actionData.blocks.findIndex((block) => block.frames),
    block = gameContent.actionData.blocks[index];
  block.speed = (block.speed + 1) & 255;
  const mem = {
    gameContent,
    read8: () => {
      throw new Error('address read');
    },
  };
  assert.equal(actionHeader(mem, gameContent.actionLayout[index] & 0xffff).speed, block.speed);
});

test('edited kind lists select their named records without cursor reads', () => {
  const gameContent = structuredClone(cartridge.gameContent),
    { blocks, kinds } = gameContent.actionData,
    kind = kinds.findIndex((n) => n !== null && blocks[n].actions.length > 1),
    list = blocks[kinds[kind]].actions;
  list[0] = list[1];
  const selected = selectedAction(
    {
      gameContent,
      read8: () => {
        throw Error('address read');
      },
    },
    kind,
    0,
  ).read();
  assert.equal(selected.token, gameContent.actionLayout[list[1]] & 0xffff);
  assert.equal(selected.header.speed, blocks[list[1]].speed);
});
