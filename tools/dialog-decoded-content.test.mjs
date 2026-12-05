import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { dialogContent } from '../src/content/dialogs.mjs';

test('all dialogs, topics, portraits and dialog tables match without cartridge reads', () => {
  const raw = new VmMemory(cartridge.rom, undefined, null, cartridge.present),
    mem = {
      gameContent: structuredClone(cartridge.gameContent),
      read8() {
        throw Error('address read');
      },
    };
  assert.deepEqual(dialogContent(mem), dialogContent(raw));
  assert.equal(dialogContent(mem), dialogContent(mem), 'catalogue reused');
});

test('dialog and topic edits reach their records and preserve optional entries', () => {
  const gameContent = structuredClone(cartridge.gameContent),
    row = gameContent.dialogRows[0];
  row.music = 0;
  row.mirror = !row.mirror;
  row.entries = [
    { key: 'greeting', topics: [], text: '9D:8001' },
    { key: 3, topics: [1, 2], script: 5, text: '9E:8002' },
  ];
  gameContent.topics[0] = '9D:8003';
  const content = dialogContent({ gameContent }),
    actual = content.dialogs[row.dialog];
  assert.equal(actual.music, 0);
  assert.equal(actual.mirror, row.mirror);
  assert.deepEqual(actual.entries, [
    { key: 'greeting', topics: [], script: null, text: 1 },
    { key: 3, topics: [1, 2], script: 5, text: 0x8002 },
  ]);
  assert.equal(content.topicNames[0], 3);
  assert.equal(content.portraits[actual.portrait].address, row.portrait);
});
