import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge, cartridgeMemory } from './cartridge-harness.mjs';
import { editedCartridge } from './edited-cartridge.mjs';
import { transferSourceByte } from '../src/platform/transfer-sources.mjs';
import { PictureVideo } from '../src/video/picture-video.mjs';
import { requireRomAddress } from '../src/data/rom-bytes.mjs';
import { readFileSync } from 'node:fs';
import { characterSources, planes } from '../src/data/character-sheets.mjs';
import { readBmp } from '../src/data/tiles.mjs';
import { cycleRecords } from '../src/content/cycle-records.mjs';
import { paletteColour } from '../src/content/palette-records.mjs';
import { tableSourceByte } from '../src/data/named-tables.mjs';
import { LOOKUP_TABLES } from '../src/data/tables.mjs';

const paletteSources = (content) =>
  content.paletteRanges.map((row) => ({
    token: row.token,
    count: row.values.length,
  }));

test('all palette, portrait and cycle colours reach actual transfers without image reads', () => {
  const content = structuredClone(cartridge.gameContent),
    mem = cartridgeMemory(),
    raw = cartridgeMemory();
  mem.gameContent = content;
  raw.gameContent = null;
  mem.read8 = () => assert.fail('palette image read');
  for (const { token, count } of paletteSources(content)) {
    for (let n = 0; n < count * 2; n++)
      assert.equal(transferSourceByte(mem, token + n), raw.read8(token + n));
    const actual = new PictureVideo(mem),
      expected = new PictureVideo(raw);
    for (const video of [actual, expected]) video.sendPaletteStep(token, count * 2, 0x81);
    assert.deepEqual(actual.palette, expected.palette);
    assert.deepEqual(actual.channels, expected.channels);
  }
});

test('validated colour edits and incomplete transfers preserve byte ordering and the committed prefix', async () => {
  let token;
  const edited = await editedCartridge({
    'vm-palettes.json': ({ palettes }) => {
      token = requireRomAddress(palettes[0].address);
      palettes[0].colors[0] = '7C1F';
    },
    'vm-palette-cycles.json': ({ cycles }) => {
      cycles[0].colors[0] = '03E0';
    },
    'vm-portraits.json': ({ portraits }) => {
      portraits[0].colors[0] = '001F';
    },
  });
  const mem = cartridgeMemory(),
    content = structuredClone(edited.gameContent);
  mem.gameContent = content;
  const row = content.paletteRanges.find((row) => row.token === token);
  const portrait = content.portraits[0];
  const reads = [];
  mem.read8 = (at) => {
    reads.push(at);
    throw Error('source absent');
  };
  const video = new PictureVideo(mem);
  video.sendPaletteStep(token, 2, 7);
  assert.equal(video.palette[7], 0x7c1f);
  assert.equal(transferSourceByte(mem, requireRomAddress(portrait.address) + 3), 31);
  const cycleToken = cycleRecords(mem).colours[0].token;
  assert.equal(transferSourceByte(mem, cycleToken), 0xe0);
  const end = row.end;
  assert.throws(() => video.sendPaletteStep(end - 2, 4, 9), /source absent/);
  assert.deepEqual(reads, [end]);
  assert.equal(video.palette[9], row.values.at(-1));
});

const vram = JSON.parse(readFileSync(new URL('../assets/vm-vram.json', import.meta.url), 'utf8')),
  sheets = () =>
    Object.fromEntries(
      Object.entries(vram.sheets).map(([format, name]) => [
        format,
        readBmp(readFileSync(new URL(`../assets/${name}`, import.meta.url))),
      ]),
    );

test('all character sheets supply exact transfer bytes and picture state without image reads', () => {
  const sources = cartridge.gameContent.characterSources;
  assert.equal(sources.length, 11);
  for (const range of vram.ranges) {
    const source = requireRomAddress(range.address),
      count = range.tiles * planes(range.format) * 8,
      raw = cartridgeMemory(),
      mem = cartridgeMemory();
    raw.gameContent = null;
    mem.gameContent = { characterSources: structuredClone(sources) };
    mem.read8 = () => assert.fail('image read');
    for (let n = 0; n < count; n++)
      assert.equal(transferSourceByte(mem, source + n), raw.read8(source + n));
    const actual = new PictureVideo(mem),
      expected = new PictureVideo(raw);
    for (const picture of [actual, expected]) {
      picture.setVramIncrement(0x80);
      picture.setUpVramTransfer(source, count);
      picture.startVramTransfer(0x1234);
    }
    assert.deepEqual(actual.vram, expected.vram);
    assert.deepEqual(actual.channels, expected.channels);
    assert.deepEqual(actual.settings(), expected.settings());
  }
});

test('pixel edits determine transfer bytes; other sources keep live reads', () => {
  const original = sheets(),
    edited = sheets(),
    range = vram.ranges[0],
    address = requireRomAddress(range.address),
    memory = (pixels) => ({
      gameContent: { characterSources: characterSources(vram.ranges, pixels) },
      read8: () => assert.fail('image read'),
    });
  edited[range.format].pixels[0] ^= 1;
  assert.equal(
    transferSourceByte(memory(edited), address),
    transferSourceByte(memory(original), address) ^ 0x80,
  );
  const reads = [],
    mem = { gameContent: cartridge.gameContent, read8: (at) => (reads.push(at), 123) };
  assert.equal(transferSourceByte(mem, 0x7e1000), 123);
  assert.deepEqual(reads, [0x7e1000]);
});

test('every table byte reaches transfers from the loaded table, edits included', () => {
  const raw = cartridgeMemory(),
    mem = cartridgeMemory(),
    content = structuredClone(cartridge.gameContent);
  raw.gameContent = null;
  mem.gameContent = content;
  mem.read8 = () => assert.fail('table image read');
  for (const table of LOOKUP_TABLES)
    for (let n = 0; n < table.length; n++)
      assert.equal(tableSourceByte(mem, table.address + n), raw.read8(table.address + n));
  content.tableRecords.get('scene_picture_fill')[0] = 0x5a;
  assert.equal(transferSourceByte(mem, 0x81ee4e), 0x5a);
  assert.equal(tableSourceByte(mem, 0x81ee4f), undefined);
});

test('fixed-source fills read their loaded byte once and match the image fill', () => {
  for (const source of [0x81ee4e, 0x81a7fb, 0x81ac8c, 0x81b258]) {
    const raw = cartridgeMemory(),
      mem = cartridgeMemory();
    raw.gameContent = null;
    let reads = 0;
    mem.read8 = () => assert.fail('fill image read');
    const loaded = mem.gameContent;
    mem.gameContent = {
      ...loaded,
      tableRecords: new Proxy(loaded.tableRecords, {
        get: (target, key) =>
          key === 'get' ? (name) => (reads++, target.get(name)) : Reflect.get(target, key),
      }),
    };
    const actual = new PictureVideo(mem),
      expected = new PictureVideo(raw);
    for (const video of [actual, expected]) video.clearVram(source);
    assert.equal(reads, 1);
    assert.deepEqual(actual.vram, expected.vram);
    assert.deepEqual(actual.channels, expected.channels);
  }
});

test('title colours come from the loaded title palette', () => {
  const raw = cartridgeMemory(),
    mem = cartridgeMemory();
  raw.gameContent = null;
  mem.read8 = () => assert.fail('title colour image read');
  for (let at = 0x85ebc0; at < 0x85ec40; at += 2)
    assert.equal(paletteColour(mem, at), raw.read16(at));
  assert.throws(() => paletteColour(mem, 0x85ebc1), /loaded_palette_required/);
});
