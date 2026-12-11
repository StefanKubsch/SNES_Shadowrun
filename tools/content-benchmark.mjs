// Repeatable loaded-content workloads, separate from rendering and audio.
// Run before and after a content migration: node tools/content-benchmark.mjs.
import { serialize } from 'node:v8';
import { cartridge, readAsset } from './cartridge-harness.mjs';
import { buildLanguage } from '../src/data/language.mjs';
import { loadCartridge } from '../src/data/cartridge.mjs';
import { runnerContent } from '../src/content/runners.mjs';
import { eachTextPair } from '../src/content/texts.mjs';
import { animationPicture } from '../src/content/animations.mjs';
import { glyphRow, glyphWidth } from '../src/content/font.mjs';
import { roomHeaderContent } from '../src/content/room-entry.mjs';
import { objectPicture } from '../src/content/pictures.mjs';
import { objectRecords } from '../src/content/object-records.mjs';
import { graphicRecords } from '../src/content/graphic-records.mjs';
import { tilesetRecords } from '../src/content/tileset-records.mjs';
import { paletteRange } from '../src/content/palette-records.mjs';
import { paletteCycleRecord } from '../src/content/scenes.mjs';
import { BYTE_SIGN, BYTE_VALUES } from '../src/constants/bits.mjs';
import { TILE_SIZE } from '../src/constants/ppu.mjs';

const ITERATIONS = 200000,
  ROUNDS = 5,
  MICROSECONDS_PER_MS = 1000;
const content = structuredClone(cartridge.gameContent);
const mem = {
  gameContent: content,
  read8: () => {
    throw Error('unexpected image read');
  },
};
const language = buildLanguage(
  JSON.parse(new TextDecoder().decode(await readAsset('vm-texts-de.json'))),
  cartridge.gameContent.tables,
);
const directions = content.motionRecords.records.slice(1).map((record) => record.index);
const pictures = content.pictures.map((row) => row.address);
const firstTextId = 1; // The first loaded text reference (step 478).
let checksum = 0;
const workloads = {
  animation: (i) => animationPicture(mem, directions[i % directions.length], 0),
  font: (i) => glyphWidth(mem, i % BYTE_SIGN) + glyphRow(mem, i % (BYTE_SIGN * TILE_SIZE)),
  room: (i) => roomHeaderContent(mem, (i % content.roomLayout.headers.length) + 1).cameraToken,
  picture: (i) => objectPicture(mem, pictures[i % pictures.length]).width,
  'palette-cycle': (i) => paletteCycleRecord(mem, i % BYTE_VALUES) ?? 0,
};
for (const [name, work] of Object.entries(workloads)) {
  if (name === 'font') mem.languageData = language;
  for (let i = 0; i < ITERATIONS; i++) checksum = (checksum + work(i)) | 0;
  const samples = [];
  for (let round = 0; round < ROUNDS; round++) {
    const start = performance.now();
    for (let i = 0; i < ITERATIONS; i++) checksum = (checksum + work(i)) | 0;
    samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  console.log(
    JSON.stringify({
      name,
      iterations: ITERATIONS,
      medianMs: samples[Math.floor(ROUNDS / 2)],
      nsPerQuery:
        (samples[Math.floor(ROUNDS / 2)] * MICROSECONDS_PER_MS * MICROSECONDS_PER_MS) / ITERATIONS,
    }),
  );
}
const firstQueries = {
  'runner-first-query': (mem) => runnerContent(mem)[0].object,
  'scene-first-query': (mem) => mem.gameContent.sceneRows[0].tileset,
  'text-first-query': (mem) => {
    let first = 0;
    eachTextPair(mem, firstTextId, (pair) => {
      first = pair;
      return true;
    });
    return first;
  },
  'picture-first-query': (mem) => objectPicture(mem, pictures[0]).width,
  'object-first-query': (mem) => objectRecords(mem)[0].positions[0],
  'graphic-first-query': (mem) => {
    const graphic = graphicRecords(mem).graphics[0];
    return graphic.tiles?.[0] ?? graphic.cells[0].tile;
  },
  'tileset-first-query': (mem) => tilesetRecords(mem).sets[0].blocks[0].words[0],
  'palette-first-query': (mem) => paletteRange(mem, 0x8cf624).values[0],
};
for (const name of [...Object.keys(firstQueries), 'asset-load', 'worker-clone']) {
  const samples = [];
  for (let round = 0; round < ROUNDS; round++) {
    const cold = firstQueries[name] ? { gameContent: structuredClone(content) } : null;
    const start = performance.now();
    if (cold) checksum = (checksum + firstQueries[name](cold)) | 0;
    else if (name === 'worker-clone')
      checksum = (checksum + structuredClone(content).pictures.length) | 0;
    else await loadCartridge(readAsset);
    samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  console.log(JSON.stringify({ name, medianMs: samples[Math.floor(ROUNDS / 2)] }));
}
console.log(
  JSON.stringify({
    checksum,
    loadedContentSerializedBytes: serialize(cartridge.gameContent).length,
    workerContentSerializedBytes: serialize(content).length,
    loadedTextSerializedBytes: serialize(cartridge.gameContent.texts).length,
  }),
);
