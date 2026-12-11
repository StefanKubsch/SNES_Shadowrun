import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge, readAsset } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { dialogContent } from '../src/content/dialogs.mjs';
import { readDialogs } from './read-dialogs.mjs';
import { readPortraits } from './read-dialogs.mjs';
import { readTopics } from './read-dialogs.mjs';
import { readNumericTables } from './read-tables.mjs';
import { loadCartridge } from '../src/data/cartridge.mjs';
import { textReference } from '../src/content/texts.mjs';

test('all dialogs, topics, portraits and dialog tables match without cartridge reads', () => {
  // The reference decodes the records from the image with the original readers.
  const raw = new VmMemory(cartridge.rom, undefined, null),
    read8 = (at) => raw.read8(at),
    mem = {
      gameContent: structuredClone(cartridge.gameContent),
      read8() {
        throw Error('address read');
      },
    };
  const sourcePortraits = readPortraits(read8),
    portraitIndex = new Map(sourcePortraits.map((row, index) => [row.address, index])),
    textId = (label) =>
      (parseInt(label.slice(3), 16) & 0x7fff) | (label.startsWith('9E') ? 0x8000 : 0),
    tables = readNumericTables(read8),
    dialogs = [];
  for (const row of readDialogs(read8))
    dialogs[row.dialog] = {
      portrait: portraitIndex.get(row.portrait),
      music: row.music,
      mirror: row.mirror,
      entries: row.entries.map((entry) => ({
        ...entry,
        script: entry.script ?? null,
        text: textId(entry.text),
      })),
    };
  const { portraits, ...actual } = dialogContent(mem),
    reference = sourcePortraits,
    expected = {
      dialogs,
      music: tables.find((row) => row.name === 'dialog_music').values,
      // Step 478: the menu and topic names are text references.
      menu: tables
        .find((row) => row.name === 'dialog_menu_items')
        .values.filter(Boolean)
        .map((id) => textReference(mem, id)),
      topicNames: readTopics(read8).map((label) => textReference(mem, textId(label))),
    };
  assert.deepEqual(actual, expected);
  assert.equal(portraits.length, reference.length);
  portraits.forEach((row, index) => {
    assert.equal(row.address, reference[index].address);
    assert.equal(row.stream, reference[index].stream);
    assert.deepEqual(
      row.colours.values,
      reference[index].colors.map((value) => parseInt(value, 16)),
    );
  });
  assert.equal(dialogContent(mem), dialogContent(mem), 'catalogue reused');
});

test('dialog and topic edits compile before worker cloning and preserve optional entries', async () => {
  let editedRow;
  const loaded = await loadCartridge(async (name) => {
    const bytes = await readAsset(name);
    if (!['vm-dialogs.json', 'vm-topics.json'].includes(name)) return bytes;
    const asset = JSON.parse(new TextDecoder().decode(bytes));
    if (name === 'vm-topics.json') asset.topics[0] = '9D:8003';
    else {
      const row = asset.dialogs[0];
      row.music = 0;
      row.mirror = !row.mirror;
      row.entries = [
        { key: 'greeting', topics: [], text: '9D:8001' },
        { key: 3, topics: [1, 2], script: 5, text: '9E:8002' },
      ];
      editedRow = row;
    }
    return new TextEncoder().encode(JSON.stringify(asset));
  });
  const gameContent = structuredClone(loaded.gameContent),
    content = dialogContent({ gameContent }),
    actual = content.dialogs[editedRow.dialog];
  assert.equal(actual.music, 0);
  assert.equal(actual.mirror, editedRow.mirror);
  assert.deepEqual(actual.entries, [
    { key: 'greeting', topics: [], script: null, text: 1 },
    { key: 3, topics: [1, 2], script: 5, text: 0x8002 },
  ]);
  assert.equal(content.topicNames[0], textReference({ gameContent }, 3));
  assert.equal(content.portraits[actual.portrait].address, editedRow.portrait);
  assert.equal(content.portraits, gameContent.portraits);
  assert.equal(content.music, gameContent.tableRecords.get('dialog_music'));
  assert.equal(gameContent.dialogRows, undefined);
  assert.equal(gameContent.topics, undefined);
});
