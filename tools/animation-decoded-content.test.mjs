import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { frameWord } from '../src/content/animations.mjs';

test('all animation directions and frame words match without cartridge reads', () => {
  const raw = new VmMemory(cartridge.rom, undefined, null, cartridge.present),
    mem = {
      gameContent: structuredClone(cartridge.gameContent),
      read8: () => {
        throw new Error('address read');
      },
    };
  mem.gameContent.actionData.blocks.forEach((block, index) => {
    if (!block.frames) return;
    const cursor = mem.gameContent.actionLayout[index] + 8;
    // A null direction reads the table itself; regular frame offsets are even.
    for (let offset = 0; offset < 8 + block.frames.length * 2 - 1; offset += 2)
      assert.equal(frameWord(mem, cursor, offset), frameWord(raw, cursor, offset));
  });
});

test('frame edits keep the picture bank bit and do not read the shared image', () => {
  const gameContent = structuredClone(cartridge.gameContent),
    index = gameContent.actionData.blocks.findIndex((block) => block.frames?.length),
    block = gameContent.actionData.blocks[index];
  block.frames[0] = '9C:ABCD';
  const mem = {
    gameContent,
    read8: () => {
      throw new Error('address read');
    },
  };
  assert.equal(frameWord(mem, gameContent.actionLayout[index] + 8, 8), 0xabcd);
});
