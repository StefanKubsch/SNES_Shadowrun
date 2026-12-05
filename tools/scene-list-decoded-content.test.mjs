import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { sceneCommands, cutsceneListReference } from '../src/content/scene-commands.mjs';
import { cutsceneSceneList } from '../src/content/cutscenes.mjs';
import { runSceneList } from '../src/system/scene-list.mjs';
import { frameControlState } from '../src/state/frame-control.mjs';

const address = (label) => parseInt(label.replace(':', ''), 16);
test('all loaded scene commands and continuation chains match the original byte parser', () => {
  const raw = new VmMemory(cartridge.rom, undefined, null, cartridge.present),
    mem = { gameContent: cartridge.gameContent, read8: () => assert.fail('image read') };
  for (const run of mem.gameContent.sceneListRuns)
    for (const list of run.lists) {
      const read = (side) =>
        Array.from(sceneCommands(side, address(list.address)), (command) => ({ ...command }));
      assert.deepEqual(read(mem), read(raw), list.address);
    }
  for (let n = 0; n < 6; n++) assert.equal(cutsceneSceneList(mem, n), cutsceneSceneList(raw, n));
  assert.equal(cutsceneListReference(mem, 6), undefined);
});

test('scene list edits execute callback and port commands without reading the list image', () => {
  const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
  mem.gameContent = structuredClone(cartridge.gameContent);
  const list = mem.gameContent.sceneListRuns[0].lists[0];
  list.commands = [{ pointer: '81:1234' }, { port: '2100', value: '00' }];
  mem.read8 = () => assert.fail('list image read');
  const writes = [];
  runSceneList(
    mem,
    { video: {} },
    { write: (...args) => writes.push(args) },
    address(list.address),
  );
  const state = frameControlState(mem.wram);
  assert.equal(state.callback, 0x811234);
  assert.equal(state.callbackBankWord, 0x81);
  assert.deepEqual(writes, [[0x802100, 0, 1, 0x81ecc7]]);
});

test('edited command aliases retain the original lazy parser and frontier', () => {
  const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
  mem.gameContent = structuredClone(cartridge.gameContent);
  mem.gameContent.tables.find((t) => t.name === 'scene_list_commands').values[2] = '81:EC41';
  const list = 0x81f499,
    reads = [],
    read8 = mem.read8.bind(mem);
  mem.read8 = (at) => (reads.push(at), read8(at));
  const iterator = sceneCommands(mem, list);
  assert.equal(iterator.next().value.operation, 'noop');
  assert.throws(() => iterator.next(), { reason: 'main_scene_command_frontier' });
  assert.deepEqual(reads, [list, list + 1]);
});
