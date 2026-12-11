import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge, readAsset } from './cartridge-harness.mjs';
import { loadFullCartridge } from './full-cartridge.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { readNumericTables } from './read-tables.mjs';
import { prepareSceneCommands } from '../src/data/scene-commands.mjs';
import { sceneCommands, cutsceneListReference } from '../src/content/scene-commands.mjs';
import { cutsceneSceneList } from '../src/content/cutscenes.mjs';
import { runSceneList } from '../src/system/scene-list.mjs';
import { frameControlState } from '../src/state/frame-control.mjs';

const referenceContent = (raw) => {
  const tables = readNumericTables((at) => raw.read8(at));
  return {
    tables,
    sceneDispatch: prepareSceneCommands(new Map(tables.map((row) => [row.name, row.values]))),
  };
};

test('all loaded scene commands and continuation chains match the original byte parser', () => {
  const raw = new VmMemory(cartridge.rom, undefined, null),
    mem = {
      gameContent: structuredClone(cartridge.gameContent),
      read8: () => assert.fail('image read'),
    };
  raw.gameContent = referenceContent(raw);
  for (const [token] of mem.gameContent.scenePrograms.lists) {
    const read = (side) => Array.from(sceneCommands(side, token), (command) => ({ ...command }));
    assert.deepEqual(read(mem), read(raw), token.toString(16));
  }
  for (let n = 0; n < 6; n++) assert.equal(cutsceneSceneList(mem, n), cutsceneSceneList(raw, n));
  assert.equal(cutsceneListReference(mem, 6), undefined);
});

test('scene list edits execute callback and port commands without reading the list image', () => {
  const mem = new VmMemory(cartridge.rom, undefined, null);
  mem.gameContent = structuredClone(cartridge.gameContent);
  const [token] = mem.gameContent.scenePrograms.lists.keys();
  mem.gameContent.scenePrograms.lists.set(token, [
    { operation: 'callback', offset: 0x1234, bankWord: 0x81 },
    { operation: 'register', register: 0x2100, value: 0 },
  ]);
  mem.read8 = () => assert.fail('list image read');
  const writes = [];
  runSceneList(mem, { video: {} }, { write: (...args) => writes.push(args) }, token);
  const state = frameControlState(mem.wram);
  assert.equal(state.callback, 0x811234);
  assert.equal(state.callbackBankWord, 0x81);
  assert.deepEqual(writes, [[0x802100, 0, 1, 0x81ecc7]]);
});

test('edited command aliases retain the original lazy parser and frontier', async () => {
  const loaded = await loadFullCartridge(async (name) => {
    const bytes = await readAsset(name);
    if (name !== 'vm-tables.json') return bytes;
    const asset = JSON.parse(new TextDecoder().decode(bytes));
    asset.tables.find((row) => row.name === 'scene_list_commands').values[2] = '81:EC41';
    return new TextEncoder().encode(JSON.stringify(asset));
  });
  const mem = new VmMemory(loaded.rom, undefined, null);
  mem.gameContent = structuredClone(loaded.gameContent);
  assert.equal(mem.gameContent.sceneDispatch.standard, false);
  const list = 0x81f499,
    reads = [],
    read8 = mem.read8.bind(mem);
  mem.read8 = (at) => (reads.push(at), read8(at));
  const iterator = sceneCommands(mem, list);
  assert.equal(iterator.next().value.operation, 'noop');
  assert.throws(() => iterator.next(), { reason: 'main_scene_command_frontier' });
  assert.deepEqual(reads, [list, list + 1]);
});

test('loading compiles edited scene commands and references before worker cloning', async () => {
  let editedPort, editedList;
  const edited = await loadFullCartridge(async (name) => {
    const bytes = await readAsset(name);
    if (name !== 'vm-scene-lists.json') return bytes;
    const asset = JSON.parse(new TextDecoder().decode(bytes));
    const run = asset.runs[1];
    editedList = parseInt(run.lists[0].address.replace(':', ''), 16);
    asset.runs[0].table[0] = run.lists[0].address;
    const command = run.lists.flatMap((list) => list.commands).find((command) => 'port' in command);
    command.value = '00';
    editedPort = parseInt(command.port, 16);
    return new TextEncoder().encode(JSON.stringify(asset));
  });
  const raw = new VmMemory(edited.rom, undefined, null),
    mem = {
      gameContent: structuredClone(edited.gameContent),
      read8: () => assert.fail('scene image read'),
    };
  raw.gameContent = referenceContent(raw);
  assert.equal(mem.gameContent.sceneListRuns, undefined);
  assert.equal(cutsceneSceneList(mem, 0), editedList);
  for (const [token] of mem.gameContent.scenePrograms.lists)
    assert.deepEqual(
      [...sceneCommands(mem, token)],
      Array.from(sceneCommands(raw, token), (command) => ({ ...command })),
    );
  assert.ok(
    [...mem.gameContent.scenePrograms.lists.values()]
      .flat()
      .some((command) => command.register === editedPort && command.value === 0),
  );
});

test('scene dispatch targets and operations are prepared before worker cloning', () => {
  const raw = new VmMemory(cartridge.rom, undefined, null),
    content = structuredClone(cartridge.gameContent),
    meanings = new Map([
      [0xec41, 'noop'],
      [0xec42, 'callback'],
      [0xec4f, 'palette'],
      [0xec68, 'packed-vram'],
      [0xecb7, 'register'],
      [0xecce, 'noop'],
      [0xeccf, 'noop'],
      [0xecd0, 'noop'],
    ]);
  assert.equal(content.sceneDispatch.standard, true);
  for (const [index, entry] of content.sceneDispatch.entries.entries()) {
    const offset = raw.read16(0x81ec2f + index * 2);
    assert.deepEqual(entry, { target: 0x810000 | offset, operation: meanings.get(offset) ?? null });
  }
  const entries = content.tableRecords.get('scene_list_commands').slice();
  entries[1] = 0xecce;
  assert.equal(prepareSceneCommands(new Map([['scene_list_commands', entries]])).standard, true);
  entries[1] = 0xffff;
  const dispatch = prepareSceneCommands(new Map([['scene_list_commands', entries]]));
  assert.equal(dispatch.standard, false);
  assert.deepEqual(dispatch.entries[1], { target: 0x81ffff, operation: null });
  const mem = { gameContent: { sceneDispatch: dispatch }, read8: () => 1 };
  assert.throws(() => sceneCommands(mem, 0x7f8000).next(), {
    reason: 'main_scene_command_frontier',
    target: 0x81ffff,
    commandIndex: 2,
  });
});
