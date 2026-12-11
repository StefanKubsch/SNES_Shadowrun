import test from 'node:test';
import { textId } from '../src/content/texts.mjs';
import assert from 'node:assert/strict';
import { cartridge, readAsset } from './cartridge-harness.mjs';
import { loadCartridge } from '../src/data/cartridge.mjs';
import { LiveGame } from '../src/video/live-game.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import {
  actorRecordReference,
  actorKindReference,
  actorPlacementContent,
} from '../src/content/actors.mjs';
import { initialKindFlags, kindName, kindValue, kindFlags } from '../src/content/kinds.mjs';
import { ACTOR_BYTES } from '../src/data/actors.mjs';

const rawMemory = () => new VmMemory(cartridge.rom, undefined, null);
const noAddressRead = () => {
  throw new Error('decoded entity requested a cartridge byte');
};

test('every loaded actor and kind matches the address view without reading it', () => {
  const raw = rawMemory(),
    // The browser sends the catalogue by structured clone to its game worker.
    game = new LiveGame({ ...cartridge, gameContent: structuredClone(cartridge.gameContent) }),
    decoded = game.memory;
  decoded.read8 = decoded.read16 = noAddressRead;
  const catalogue = decoded.gameContent;
  for (let index = 0; index < catalogue.actors.length; index++) {
    const number = index * ACTOR_BYTES;
    assert.equal(catalogue.actors[index].number, number);
    assert.strictEqual(actorPlacementContent(decoded, number), catalogue.actors[index]);
    assert.equal(actorRecordReference(decoded, number), actorRecordReference(raw, number));
    assert.equal(actorKindReference(decoded, number), actorKindReference(raw, number));
    const expected = actorPlacementContent(raw, number),
      actual = actorPlacementContent(decoded, number);
    for (const field of ['flags', 'flagsWord', 'record', 'kind', 'script'])
      assert.equal(actual[field], expected[field], `actor ${index}, ${field}`);
  }
  for (let kind = 0; kind < catalogue.kinds.length; kind++) {
    for (const query of [initialKindFlags, kindValue, kindFlags])
      assert.equal(query(decoded, kind), query(raw, kind), `${query.name}, ${kind}`);
    // Step 478: the name is a text reference to the original text id.
    assert.equal(textId(decoded, kindName(decoded, kind)), kindName(raw, kind), `name, ${kind}`);
  }
});

test('asset edits and nameless kinds reach the game as decoded records', async () => {
  const loaded = await loadCartridge(async (name) => {
    const bytes = await readAsset(name);
    if (name !== 'vm-kinds.json' && name !== 'vm-actors.json') return bytes;
    const asset = JSON.parse(new TextDecoder().decode(bytes));
    if (asset.kinds) asset.kinds[0] = { name: null, value: 'BEEF', flags: '0000' };
    if (asset.actors) asset.actors[0] = { flags: '00', record: null, kind: 0, script: 0 };
    return new TextEncoder().encode(JSON.stringify(asset));
  });
  const mem = new LiveGame(loaded).memory;
  mem.read8 = mem.read16 = noAddressRead;
  assert.equal(kindName(mem, 0), 0xffff);
  assert.equal(kindValue(mem, 0), 0xbeef);
  assert.equal(initialKindFlags(mem, 0), 0);
  assert.equal(kindFlags(mem, 0), 0);
  assert.deepEqual(actorPlacementContent(mem, 0), {
    number: 0,
    flags: 0,
    flagsWord: 0,
    record: 0,
    kind: 0,
    script: 0,
  });
});

test('out-of-table kinds retain the original doubling carry with a catalogue installed', () => {
  let address;
  const mem = {
    gameContent: cartridge.gameContent,
    read16(at) {
      address = at;
      return 0x1234;
    },
  };
  const raw = { read16: mem.read16 };
  for (let kind = cartridge.gameContent.kinds.length; kind <= 0xffff; kind++) {
    assert.equal(kindValue(mem, kind), 0x1234);
    const actual = address;
    kindValue(raw, kind);
    assert.equal(actual, address);
  }
});

test('unaligned and out-of-table actors keep isolated reads and partial failures', () => {
  const reads = [];
  const mem = {
    gameContent: cartridge.gameContent,
    read8(at) {
      reads.push(at);
      if (reads.length === 2) throw new Error('missing high byte');
      return 0x12;
    },
  };
  for (const number of [1, cartridge.gameContent.actors.length * ACTOR_BYTES, 0xffff]) {
    reads.length = 0;
    assert.throws(() => actorRecordReference(mem, number), /missing high byte/);
    assert.equal(reads.length, 2);
    assert.equal(reads[1], reads[0] + 1);
  }
});
