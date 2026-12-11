import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { motionAsset, loadMotionEdit } from './motion-content-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { animationPicture, firstAnimationFrame } from '../src/content/animations.mjs';

test('all animation directions and frame words match without cartridge reads', () => {
  const raw = new VmMemory(cartridge.rom, undefined, null),
    mem = {
      gameContent: structuredClone(cartridge.gameContent),
      read8: () => {
        throw new Error('address read');
      },
    };
  motionAsset.blocks.forEach((block, index) => {
    if (!block.frames) return;
    const cursor = mem.gameContent.motionRecords.layout[index] + 8,
      reference = mem.gameContent.motionRecords.headers.get((cursor - 8) & 0xffff).index;
    for (let direction = 0; direction < 8; direction++)
      assert.equal(firstAnimationFrame(mem, reference, direction), raw.read8(cursor + direction));
    // A null direction reads the table itself; regular frame offsets are even.
    for (let offset = 0; offset < 8 + block.frames.length * 2 - 1; offset += 2)
      assert.equal(
        animationPicture(mem, reference, offset),
        animationPicture(raw, cursor & 0xffff, offset),
      );
  });
});

test('frame edits keep the picture bank bit through loading and worker cloning', async () => {
  const index = motionAsset.blocks.findIndex((block) => block.frames?.length),
    edited = await loadMotionEdit((asset) => {
      asset.blocks[index].frames[0] = '9C:ABCD';
    }),
    gameContent = structuredClone(edited.gameContent),
    mem = { gameContent, read8: () => assert.fail('address read') };
  const reference = gameContent.motionRecords.headers.get(
    gameContent.motionRecords.layout[index] & 0xffff,
  ).index;
  assert.equal(animationPicture(mem, reference, 8), 0xabcd);
});
