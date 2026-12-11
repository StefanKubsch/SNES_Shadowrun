import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cartridge, cartridgeMemory, readAsset } from './cartridge-harness.mjs';
import {
  scriptArgumentWords,
  nativeArgumentWords,
  returnBytes,
  nativeTarget,
} from '../src/content/script-calls.mjs';
import { createTask, finishCall, CALL_SCRIPT } from '../src/script/tasks.mjs';
import { scriptCallSignatures } from '../src/data/scripts.mjs';
import { placeScriptBytes } from './image-scripts.mjs';
import { loadFullCartridge } from './full-cartridge.mjs';
import { VmMemory, ROM_SIZE } from '../src/vm/memory.mjs';
import * as V from '../src/vm/layout.mjs';

import { cartridgeImage } from './cartridge-image.mjs';
const decoded = () => ({
  gameContent: { callSignatures: structuredClone(cartridge.gameContent.callSignatures) },
  read8: () => assert.fail('image byte read'),
  read16: () => assert.fail('image word read'),
});
test('all script/native call signatures match source tables without image reads', () => {
  const raw = cartridgeMemory();
  raw.gameContent = null;
  const expected = raw,
    actual = decoded(),
    calls = cartridge.gameContent.callSignatures;
  assert.equal(calls.scripts.length, 937);
  for (let id = 0; id < calls.scripts.length; id++) {
    assert.equal(scriptArgumentWords(actual, id), scriptArgumentWords(expected, id));
    assert.equal(returnBytes(actual, false, id), returnBytes(expected, false, id));
  }
  for (let id = 0; id < calls.natives.length; id++) {
    assert.equal(nativeArgumentWords(actual, id), nativeArgumentWords(expected, id));
    assert.equal(returnBytes(actual, true, id), returnBytes(expected, true, id));
    assert.equal(nativeTarget(actual, id), nativeTarget(expected, id));
  }
});

test('loaded zero counts, result publication and replacement catalogues remain authoritative', () => {
  const mem = decoded(),
    signatures = mem.gameContent.callSignatures,
    source = mem;
  signatures.scripts[0].argumentWords = 0;
  signatures.natives[0].argumentWords = 0;
  signatures.natives[0].target = 0x80c401;
  assert.equal(nativeArgumentWords(source, 0), 0);
  assert.equal(nativeTarget(source, 0), 0x80c401);
  const task = createTask(mem, 0),
    pending = () => {
      task.call = { kind: CALL_SCRIPT, id: 0 };
    };
  Object.defineProperty(signatures.scripts[0], 'returnBytes', {
    get() {
      assert.equal(task.call, null);
      return 0;
    },
  });
  task.input = 123;
  pending();
  finishCall(mem, task, null);
  assert.equal(task.input, 123);
  mem.gameContent = { callSignatures: structuredClone(cartridge.gameContent.callSignatures) };
  mem.gameContent.callSignatures.scripts[0].argumentWords = 3;
  assert.equal(scriptArgumentWords(source, 0), 3);
});

test('exceptional call ids keep their original byte and word reads', () => {
  const mem = decoded(),
    reads = [],
    source = mem;
  mem.read8 = (at) => (reads.push(['byte', at]), 11);
  mem.read16 = (at) => (reads.push(['word', at]), 0x1234);
  for (const id of [-1, 0.5, 937, 65535, '0']) {
    reads.length = 0;
    assert.equal(scriptArgumentWords(source, id), 5);
    assert.equal(nativeArgumentWords(source, id), 11);
    assert.equal(returnBytes(source, true, id), 11);
    assert.equal(nativeTarget(source, id), 0x801234);
    assert.deepEqual(reads, [
      ['byte', V.SCRIPT_ARGUMENT_BYTES + id],
      ['byte', V.NATIVE_ARGUMENT_COUNTS + id],
      ['byte', V.NATIVE_RETURN_BYTES + id],
      ['word', V.NATIVE_POINTERS + 2 * id],
    ]);
  }
});

test('call records retain byte normalization and odd argument-byte truncation', () => {
  const layout = JSON.parse(readFileSync('assets/vm-cartridge.json')).scripts,
    bundle = JSON.parse(readFileSync('assets/scripts.json'));
  layout.scriptAddresses = layout.scriptAddresses.slice(0, 1);
  layout.nativeAddresses = layout.nativeAddresses.slice(0, 1);
  const scripts = [{ ...bundle.scripts[0], argumentBytes: 259, returnBytes: 257 }],
    nativeFunctions = [{ ...bundle.nativeFunctions[0], argumentWords: 257, returnBytes: 256 }],
    present = new Uint8Array(ROM_SIZE),
    rom = cartridgeImage(new Uint8Array(ROM_SIZE), present),
    bundle1 = { scripts, nativeFunctions },
    callSignatures = scriptCallSignatures(layout, bundle1),
    raw = (placeScriptBytes(rom, present, layout, bundle1), new VmMemory(rom)),
    mem = decoded();
  mem.gameContent = { callSignatures };
  const actual = mem;
  assert.equal(scriptArgumentWords(actual, 0), 1);
  assert.equal(scriptArgumentWords(actual, 0), scriptArgumentWords(raw, 0));
  assert.equal(nativeArgumentWords(actual, 0), nativeArgumentWords(raw, 0));
  assert.equal(returnBytes(actual, false, 0), returnBytes(raw, false, 0));
  assert.equal(returnBytes(actual, true, 0), 0);
});

test('edited call metadata reaches direct queries before worker execution', async () => {
  const loaded = await loadFullCartridge(async (name) => {
    const bytes = await readAsset(name);
    if (name !== 'scripts.json') return bytes;
    const asset = JSON.parse(new TextDecoder().decode(bytes));
    asset.scripts[0].argumentBytes = 4;
    asset.scripts[0].returnBytes = 1;
    asset.nativeFunctions[0].argumentWords = 3;
    asset.nativeFunctions[0].returnBytes = 0;
    return new TextEncoder().encode(JSON.stringify(asset));
  });
  const mem = {
    gameContent: structuredClone(loaded.gameContent),
    read8: () => assert.fail('image byte read'),
    read16: () => assert.fail('image word read'),
  };
  const raw = new VmMemory(loaded.rom, undefined, null);
  assert.equal(scriptArgumentWords(mem, 0), 2);
  assert.equal(nativeArgumentWords(mem, 0), 3);
  assert.equal(returnBytes(mem, false, 0), 1);
  assert.equal(returnBytes(mem, true, 0), 0);
  for (let id = 0; id < mem.gameContent.callSignatures.scripts.length; id++) {
    assert.equal(scriptArgumentWords(mem, id), scriptArgumentWords(raw, id));
    assert.equal(returnBytes(mem, false, id), returnBytes(raw, false, id));
  }
  for (let id = 0; id < mem.gameContent.callSignatures.natives.length; id++) {
    assert.equal(nativeArgumentWords(mem, id), nativeArgumentWords(raw, id));
    assert.equal(returnBytes(mem, true, id), returnBytes(raw, true, id));
    assert.equal(nativeTarget(mem, id), nativeTarget(raw, id));
  }
});
