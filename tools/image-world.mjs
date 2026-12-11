// World table bytes of the full image for tools (docs/READABLE-GAME.md, step 447): the
// product keeps the validated actor, kind, scene list and palette cycle records; these
// placements write their tables into the image (tools/full-cartridge.mjs). Palettes
// follow in step 450; the loader's original bytes among them must keep their value.
import { romWriter } from './image-content.mjs';
import { ACTOR_BYTES, ACTOR_TABLE, actorRecords } from '../src/data/actors.mjs';
import { KIND_BYTES, KIND_TABLE, kindRecords } from '../src/data/kinds.mjs';
import { sceneListRecords } from '../src/data/scene-lists.mjs';
import { paletteCycleRecords } from '../src/data/palette-cycles.mjs';
import { paletteRecords } from '../src/data/palettes.mjs';
import { BYTE_BITS, BYTE_MASK } from '../src/constants/bits.mjs';
import { sharedWriter } from './image-content.mjs';

const wordBytes = (v) => [v & BYTE_MASK, (v >> BYTE_BITS) & BYTE_MASK];

// Each actor row: flags byte, state record word, kind word, script word.
export function placeActorBytes(rom, present, records) {
  const put = romWriter(rom, present, 'actor_layout_changed');
  records.forEach(({ flags, record, kind, script }, n) =>
    [flags, ...wordBytes(record), ...wordBytes(kind), ...wordBytes(script)].forEach((v, k) =>
      put(ACTOR_TABLE + ACTOR_BYTES * n + k, v),
    ),
  );
  return records;
}
export const placeActors = (rom, present, asset) =>
  placeActorBytes(rom, present, actorRecords(asset));

// Each kind row: name text word, value word, flags word. The loader's original bytes
// (8C:EFDA) are accepted only with the same value.
export function placeKindBytes(rom, present, records) {
  const put = sharedWriter(rom, present, 'kind_layout_changed');
  records.forEach(({ name, value, flags }, n) =>
    [name, value, flags]
      .flatMap(wordBytes)
      .forEach((v, k) => put(KIND_TABLE + KIND_BYTES * n + k, v)),
  );
  return records;
}
export const placeKinds = (rom, present, asset) => placeKindBytes(rom, present, kindRecords(asset));

// A run of bytes the record functions emit at its start address.
const emitter = (rom, present, fault) => {
  const put = romWriter(rom, present, fault);
  return (start, bytes) => bytes.forEach((v, k) => put(start + k, v));
};
export const placeSceneLists = (rom, present, asset) =>
  sceneListRecords(asset, emitter(rom, present, 'scene_list_layout_changed'));
export const placePaletteCycles = (rom, present, asset) =>
  paletteCycleRecords(asset, emitter(rom, present, 'palette_cycle_layout_changed'));

// Each palette range: its colours as little-endian words.
function placePaletteBytes(rom, present, ranges) {
  const put = sharedWriter(rom, present, 'palette_layout_changed');
  for (const { token, values } of ranges)
    values.forEach((v, i) => wordBytes(v).forEach((b, k) => put(token + 2 * i + k, b)));
  return ranges;
}
export const placePalettes = (rom, present, asset) =>
  placePaletteBytes(rom, present, paletteRecords(asset));
