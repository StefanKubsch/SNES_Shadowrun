import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { animationDirection } from '../src/content/animations.mjs';
import { motionAsset, loadMotionEdit } from './motion-content-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import {
  kindActionList,
  actionHeader,
  actionWord,
  selectedAction,
  actionEntry,
  actionRecord,
  directionsAddress,
  directionsReference,
} from '../src/content/actions.mjs';

test('all loaded action lists, named headers and directions match original bytes', () => {
  const raw = new VmMemory(cartridge.rom, undefined, null),
    mem = {
      gameContent: structuredClone(cartridge.gameContent),
      read8: () => {
        throw new Error('address read');
      },
    };
  const { blocks, kinds } = motionAsset,
    tokens = mem.gameContent.motionRecords.layout;
  kinds.forEach((list, kind) => {
    assert.equal(kindActionList(mem, kind), kindActionList(raw, kind));
    if (list === null) return;
    blocks[list].actions.forEach((_, selection) => {
      const selected = selectedAction(mem, kind, selection),
        actual = actionRecord(mem, selected),
        expected = actionRecord(raw, selectedAction(raw, kind, selection));
      assert.equal(actual, mem.gameContent.motionRecords.actions[kind][selection]);
      assert.equal(actual, selected);
      assert.equal(actual.entry, expected.entry);
      assert.equal(actual.token, expected.token);
      // The loaded selection names its record by index; the original cursor derives.
      assert.equal(actual.directions, actual.header.index);
      assert.equal(directionsAddress(mem, actual.directions), expected.directions);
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
        assert.equal(animationDirection(mem, record.index, d), raw.read8(at + 8 + d));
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

test('edited action fields are validated before worker cloning with a shared image', async () => {
  const index = motionAsset.blocks.findIndex((block) => block.frames),
    speed = (motionAsset.blocks[index].speed + 1) & 255,
    edited = await loadMotionEdit((asset) => {
      asset.blocks[index].speed = speed;
    }),
    gameContent = structuredClone(edited.gameContent),
    mem = { gameContent, read8: () => assert.fail('address read') };
  assert.equal(gameContent.actionData, undefined);
  assert.equal(gameContent.actionLayout, undefined);
  assert.equal(actionHeader(mem, gameContent.motionRecords.layout[index] & 0xffff).speed, speed);
});

test('edited kind lists select their named records without cursor reads', async () => {
  const { blocks, kinds } = motionAsset,
    kind = kinds.findIndex((n) => n !== null && blocks[n].actions.length > 1),
    target = blocks[kinds[kind]].actions[1],
    edited = await loadMotionEdit((asset) => {
      asset.blocks[kinds[kind]].actions[0] = target;
    }),
    gameContent = structuredClone(edited.gameContent),
    mem = { gameContent, read8: () => assert.fail('address read') },
    selected = actionRecord(mem, selectedAction(mem, kind, 0));
  assert.equal(selected.token, gameContent.motionRecords.layout[target] & 0xffff);
  assert.equal(selected.header.speed, blocks[target].speed);
});

test('worker clones keep shared named action headers authoritative', () => {
  const gameContent = structuredClone(cartridge.gameContent),
    { actions, headers } = gameContent.motionRecords,
    mem = { gameContent, read8: () => assert.fail('address read') };
  for (const list of actions)
    for (const record of list ?? []) {
      assert.equal(record.header, headers.get(record.token));
      assert.equal(actionHeader(mem, record.token), record.header);
    }
  const [token, header] = headers.entries().next().value;
  header.speed = 0;
  header.frameCount = 0x80;
  assert.equal(actionHeader(mem, token).speed, 0);
  assert.equal(actionHeader(mem, token).frameCount, 0x80);
});

test('exceptional action selections defer record reads and retain carry and open-bus modes', () => {
  const reads = [],
    mem = { read8: (at) => (reads.push(at), 255) },
    selected = selectedAction(mem, 0, 0xffff);
  assert.equal(actionEntry(selected), 0xfffe);
  assert.deepEqual(reads, [0x8ced8a, 0x8ced8b]);
  reads.length = 0;
  const record = actionRecord(mem, selected);
  assert.equal(record.token, 0xffff);
  assert.equal(record.directions, 8);
  assert.deepEqual(reads, [0x8cfffe, 0x8cffff]);
  reads.length = 0;
  assert.equal(record.header.speed, 255);
  assert.deepEqual(reads, [0x8cffff]);
  for (const openBus of [true, false]) {
    reads.length = 0;
    mem.read8 = (at) => (reads.push(at), at === 0x8ced8a ? 0 : at === 0x8ced8b ? 0x44 : 0x12);
    const selection = selectedAction(mem, 0, 0);
    assert.equal(actionEntry(selection), 0x4400);
    assert.deepEqual(reads, [0x8ced8a, 0x8ced8b]);
    reads.length = 0;
    assert.equal(actionRecord(mem, selection, openBus).token, openBus ? 0x8c8c : 0x1212);
    assert.deepEqual(reads, openBus ? [] : [0x8c4400, 0x8c4401]);
  }
  mem.read8 = (at) => {
    reads.push(at);
    if (at === 0x8cffff) throw Error('record high byte');
    return 0;
  };
  reads.length = 0;
  assert.throws(() => actionRecord(mem, selected), /record high byte/);
  assert.deepEqual(reads, [0x8cfffe, 0x8cffff]);
});

test('exceptional action header fields remain lazy across bank carries and live failures', () => {
  const reads = [],
    mem = { read8: (at) => (reads.push(at), at & 255) },
    header = actionHeader(mem, 0xffff, false);
  assert.deepEqual(reads, []);
  assert.deepEqual(
    [header.speed, header.frameCount, header.palette, ...header.box, header.height],
    [255, 0, 1, 2, 3, 4, 5, 6],
  );
  assert.deepEqual(reads, [0x8cffff, ...Array.from({ length: 7 }, (_, n) => 0x8d0000 + n)]);
  mem.read8 = () => 0;
  assert.equal(header.box[0], 0);
  mem.read8 = () => {
    throw Error('header byte');
  };
  assert.throws(() => header.height, /header byte/);
});

test('worker selections share aliased lists and keep captured records after replacement', () => {
  const gameContent = structuredClone(cartridge.gameContent),
    { actions, kindLists } = gameContent.motionRecords,
    mem = { gameContent, read8: () => assert.fail('image read') };
  for (let kind = 0; kind < actions.length; kind++) {
    const alias = kindLists.indexOf(kindLists[kind]);
    assert.equal(actions[kind], actions[alias]);
  }
  const selected = selectedAction(mem, 0, 0);
  mem.gameContent = structuredClone(gameContent);
  mem.gameContent.motionRecords.actions[0][0].header.speed = 0;
  assert.equal(actionRecord(mem, selected), selected);
  assert.equal(actionRecord(mem, selected).header, gameContent.motionRecords.actions[0][0].header);
  assert.equal(actionRecord(mem, selectedAction(mem, 0, 0)).header.speed, 0);
});

test('directions references swap record addresses and indices over every word', () => {
  const mem = { gameContent: cartridge.gameContent },
    { records } = cartridge.gameContent.motionRecords;
  assert.equal(records[0], undefined);
  records.slice(1).forEach((record, n) => {
    assert.equal(record.index, n + 1);
    assert.equal(directionsReference(mem, record.directions), record.index);
  });
  // An exceptional table at a small address takes the word of the record it swaps with.
  assert.equal(directionsReference(mem, 1), records[1].directions);
  for (let word = 0; word <= 0xffff; word++)
    assert.equal(directionsAddress(mem, directionsReference(mem, word)), word);
  assert.equal(directionsReference(mem, 0), 0);
  assert.equal(directionsReference({}, 0x8c94), 0x8c94);
});
