import test from 'node:test';
import assert from 'node:assert/strict';
import { blankMemory } from './state-storage-contract.mjs';
import { frontendSpriteWord, setFrontendSpriteWord } from '../src/platform/sprite-buffer.mjs';
import {
  clearMatrixSpriteSizes,
  setMatrixSprite,
  hideMatrixSprites,
} from '../src/platform/matrix-video.mjs';

test('Matrix sprite writes retain overlapping bytes and read high bits after the live table', () => {
  const { wram } = blankMemory();
  clearMatrixSpriteSizes(wram);
  const tables = {
    spriteXBits: {
      values: {
        get 1() {
          assert.equal(frontendSpriteWord(wram, 'entries', 20), 0x03f8);
          assert.equal(frontendSpriteWord(wram, 'entries', 22), 0x3456);
          setFrontendSpriteWord(wram, 'entries', 22, 0xabcd);
          setFrontendSpriteWord(wram, 'sizes', 0, 0x8000);
          return 4;
        },
      },
    },
  };
  assert.equal(setMatrixSprite(tables, wram, 20, 0xfff8, 3, 0x3456), 24);
  assert.equal(frontendSpriteWord(wram, 'entries', 22), 0xabcd);
  // The original uses the slot within its byte, always in the first high word.
  assert.equal(frontendSpriteWord(wram, 'sizes', 0), 0x8004);
  assert.equal(frontendSpriteWord(wram, 'sizes', 2), 0);
  assert.equal(setMatrixSprite({}, wram, 0, 5, 6, 0x1234), 4);
  assert.equal(frontendSpriteWord(wram, 'entries', 0), 0x0605);
});

test('Matrix hiding keeps picture words and the preceding entry; size clearing stays shared', () => {
  const { wram } = blankMemory();
  for (let at = 0; at < 512; at += 4) {
    setFrontendSpriteWord(wram, 'entries', at, 0x1234);
    setFrontendSpriteWord(wram, 'entries', at + 2, 0xabcd);
  }
  for (let at = 0; at < 32; at += 2) setFrontendSpriteWord(wram, 'sizes', at, 0xffff);
  hideMatrixSprites(wram, 4);
  assert.equal(frontendSpriteWord(wram, 'entries', 0), 0x1234);
  for (let at = 4; at < 512; at += 4) {
    assert.equal(frontendSpriteWord(wram, 'entries', at), 0xf0ff);
    assert.equal(frontendSpriteWord(wram, 'entries', at + 2), 0xabcd);
  }
  clearMatrixSpriteSizes(wram);
  for (let at = 0; at < 32; at += 2) assert.equal(frontendSpriteWord(wram, 'sizes', at), 0);
  assert.equal(frontendSpriteWord(wram, 'entries', 510), 0xabcd);
});
