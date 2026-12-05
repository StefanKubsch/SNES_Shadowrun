import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { LiveGame } from '../src/video/live-game.mjs';
import {
  kindActionList,
  actionByte,
  actionWord,
  actionShapeByte,
  actionShapePointer,
} from '../src/content/actions.mjs';

test('all action lists, headers, directions and collision shapes use loaded records', () => {
  const raw = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
  const mem = new LiveGame({ ...cartridge, gameContent: structuredClone(cartridge.gameContent) })
    .memory;
  mem.read8 = () => {
    throw new Error('address read');
  };
  const { blocks, kinds } = mem.gameContent.actionData;
  const tokens = mem.gameContent.actionLayout;
  kinds.forEach((_, kind) => assert.equal(kindActionList(mem, kind), kindActionList(raw, kind)));
  blocks.forEach((block, index) => {
    const token = tokens[index] & 0xffff;
    if (block.actions)
      block.actions.forEach((_, n) => {
        assert.equal(actionWord(mem, token, n * 2), actionWord(raw, token, n * 2));
        assert.equal(
          actionShapePointer(mem, tokens[index] + n * 2),
          actionShapePointer(raw, tokens[index] + n * 2),
        );
      });
    else
      for (let offset = 0; offset < 16; offset++) {
        assert.equal(actionByte(mem, token, offset), actionByte(raw, token, offset));
        assert.equal(
          actionShapeByte(mem, tokens[index], offset),
          actionShapeByte(raw, tokens[index], offset),
        );
      }
  });
});

test('unknown action cursors retain byte order, bank carries and open bus', () => {
  const reads = [],
    mem = {
      gameContent: cartridge.gameContent,
      read8: (at) => {
        reads.push(at);
        return at & 255;
      },
    };
  const raw = { read8: mem.read8 };
  for (const token of [0, 0x7000, 0xffff]) {
    reads.length = 0;
    const actual = actionWord(mem, token, 1),
      addresses = [...reads];
    reads.length = 0;
    assert.equal(actual, actionWord(raw, token, 1));
    assert.deepEqual(reads, addresses);
  }
});

test('edited action fields use their own content identity even with a shared image', () => {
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
  assert.equal(actionByte(mem, gameContent.actionLayout[index] & 0xffff, 0), block.speed);
});
