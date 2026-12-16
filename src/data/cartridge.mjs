import { ORIGINAL_BYTES_FILE, fillOriginalBytes, originalByteMap } from './original-bytes.mjs';
import { sourceBytes } from './source-bytes.mjs';
import { prepareCinematicTables } from './cinematic-tables.mjs';
import { prepareFrontendTables } from './frontend-tables.mjs';
import { prepareMatrixTables } from './matrix-tables.mjs';
import { prepareSceneCommands } from './scene-commands.mjs';
// Load validated editable records and retain their decoded content.
// Compatibility bytes serve exceptional and later-phase consumers; missing code
// faults as rom_byte_absent. Packed runs are prepared after every asset edit.
// readFile(name) returns an asset as Uint8Array (fetch in browsers, fs in tools).
import { HEX_RADIX, WORD_MASK } from '../constants/bits.mjs';
import { ROM_SIZE, VmFault } from '../vm/memory.mjs';
import { scriptCallSignatures } from './scripts.mjs';
import { textPairRecords } from './texts.mjs';
import { placeTiles, readBmp, STREAM_BYTES } from './tiles.mjs';
import { paletteRecords } from './palettes.mjs';
import { characterSources } from './character-sheets.mjs';
import { placeLzStreams } from './lz-streams.mjs';
import { preparePackedRuns } from './packed-runs.mjs';
import { SNAPSHOT_SOURCES } from './packed-text-edits.mjs';
import { requireRomAddress } from './rom-bytes.mjs';
import { tilesetRecords } from './tilesets.mjs';
import { objectTypeRecords } from './object-types.mjs';
import { objectGraphicRecords } from './object-graphics.mjs';
import { sceneListRecords } from './scene-lists.mjs';
import { menuTextRecords } from './menu-texts.mjs';
import { paletteCycleRecords } from './palette-cycles.mjs';
import { roomRecords } from './rooms.mjs';
import { actorRecords } from './actors.mjs';
import { kindRecords } from './kinds.mjs';
import { actionRecords } from './actions.mjs';
import { pictureRecords } from './pictures.mjs';
import { pictureReferences } from '../content/pictures.mjs';
import {
  bankedReferenceCodec,
  encodeReference,
  referenceCodec,
} from '../content/reference-codec.mjs';
import { tilesetReferences } from '../content/tileset-records.mjs';
import { graphicReferences } from '../content/graphic-records.mjs';
import { topicWords } from './topics.mjs';
import { soundLayout } from '../platform/audio/sound-layout.mjs';
import { soundSets } from '../audio/sound-content.mjs';
import { readWav } from '../platform/audio/brr.mjs';
import { portraitRecords } from './portraits.mjs';
import { dialogRecords } from './dialogs.mjs';
import { runnerRecords } from './runners.mjs';
import { spcDriverBytes } from '../platform/audio/spc-driver.mjs';
import { tableRecords } from './tables.mjs';
import { lzBits } from './lz.mjs';
import { prepareMemberMenus } from './member-menus.mjs';
import { matrixTextRecords } from './matrix-texts.mjs';
import { fontGlyphs } from './font.mjs';
import { buildTextEdits, TEXT_EDITS_FILE } from './text-edits.mjs';
import { applyRoomTileEdits, ROOM_TILE_EDITS_FILE } from './room-tile-edits.mjs';
import { applyCharacterEdits, CHARACTER_EDITS_FILE } from './character-edits.mjs';
import { applyMapEdits, MAP_EDITS_FILE } from './map-edits.mjs';
import { applySceneEdits, SCENE_EDITS_FILE } from './scene-edits.mjs';

const CARTRIDGE_MANIFEST = 'vm-cartridge.json';
// Each placement includes its supporting files and lossless reconstruction.
const CARTRIDGE_LOAD_STAGES = 30;

// rom holds only the original-form bytes by ROM offset (src/data/original-bytes.mjs); streams
// live in source bytes (src/data/source-bytes.mjs), returned only with keepSources.
// Every other placement is tools-only: tools/full-cartridge.mjs.
export async function loadCartridge(readFile, onProgress = () => {}, { keepSources = false } = {}) {
  let completed = 0;
  onProgress(completed, CARTRIDGE_LOAD_STAGES);
  const place = (assemble, ...args) => {
    const result = assemble(...args);
    onProgress(++completed, CARTRIDGE_LOAD_STAGES);
    return result;
  };
  const manifest = JSON.parse(new TextDecoder().decode(await readFile(CARTRIDGE_MANIFEST)));
  if (manifest.format !== 'shadowrun-cartridge-data-v2' || manifest.rom_size !== ROM_SIZE)
    throw new VmFault('cartridge_format_required');
  // Keep decoded metadata for consumers leaving the address image. Placement
  // below validates every retained asset before the package is returned.
  const decodedContent = {},
    retained = new Map(
      [['rooms', 'roomData', null]].map(([source, name, field]) => [
        manifest[source].file,
        { name, field },
      ]),
    );
  const text = async (name) => {
    const asset = JSON.parse(new TextDecoder().decode(await readFile(name))),
      entry = retained.get(name);
    if (entry) decodedContent[entry.name] = entry.field ? asset[entry.field] : asset;
    return asset;
  };
  // The lookup tables first: the tile and stream encoders take their bit lengths.
  const placedTables = place(tableRecords, await text(manifest.tables.file));
  decodedContent.tables = placedTables.tables;
  decodedContent.tableRecords = new Map(decodedContent.tables.map((row) => [row.name, row.values]));
  decodedContent.tableRecords.set('matrix_animations', placedTables.animationWords);
  const bitsFor = lzBits((n) => decodedContent.tableRecords.get('lz_bit_lengths')[n]);
  decodedContent.frontendTables = prepareFrontendTables(decodedContent.tableRecords);
  decodedContent.cinematicTables = prepareCinematicTables(decodedContent.tableRecords);
  decodedContent.matrixTables = prepareMatrixTables(decodedContent.tableRecords);
  decodedContent.sceneDispatch = prepareSceneCommands(decodedContent.tableRecords);
  decodedContent.selectionSteps = decodedContent.tableRecords
    .get('selection_steps_x')
    .map((x, index) => ({
      x,
      y: decodedContent.tableRecords.get('selection_steps_y')[index],
    }));
  const scripts = await text(manifest.scripts.file);
  decodedContent.callSignatures = place(scriptCallSignatures, manifest.scripts, scripts);
  const originalTexts = await text(manifest.texts.file),
    textPairs = place(textPairRecords, originalTexts);
  decodedContent.texts = [...textPairs.values()];
  decodedContent.textReferences = referenceCodec([...textPairs.keys()]);
  const textReference = (id) => encodeReference(decodedContent.textReferences, id);
  decodedContent.memberMenus = prepareMemberMenus(decodedContent.tableRecords, textReference);
  decodedContent.textTree = originalTexts.tree;
  const originalMenus = await text(manifest.menu_texts.file);
  const originalMatrix = await text(manifest.matrix_texts.file);
  const textEdits = buildTextEdits(
    await text(TEXT_EDITS_FILE),
    originalTexts.texts,
    originalMenus.texts,
    originalMatrix.texts,
  );
  // Streams, the scene table and the original bytes behind them: all that loading reads.
  const store = sourceBytes();
  const tiles = await text(manifest.tiles.file);
  place(
    placeTiles,
    store,
    tiles,
    await Promise.all(tiles.sheets.map(async (name) => readBmp(await readFile(name)).pixels)),
    bitsFor,
  );
  const paletteRanges = place(paletteRecords, await text(manifest.palettes.file));
  const vram = await text(manifest.vram.file),
    sheets = {};
  for (const [format, name] of Object.entries(vram.sheets))
    sheets[format] = readBmp(await readFile(name));
  decodedContent.characterSources = place(characterSources, vram.ranges, sheets);
  const lz = await text(manifest.lz.file),
    lzSheets = {};
  for (const [format, name] of Object.entries(lz.sheets))
    lzSheets[format] = readBmp(await readFile(name));
  const scenes = await text(manifest.scenes.file);
  decodedContent.sceneRows = place(placeLzStreams, store, lz, lzSheets, scenes, bitsFor);
  decodedContent.tilesetRecords = place(tilesetRecords, await text(manifest.tilesets.file));
  decodedContent.tilesetReferences = tilesetReferences(decodedContent.tilesetRecords.sets);
  decodedContent.objectRecords = place(objectTypeRecords, await text(manifest.objects.file));
  decodedContent.objectReferences = referenceCodec(
    decodedContent.objectRecords.map((record) => record.token & WORD_MASK),
  );
  decodedContent.graphicRecords = place(
    objectGraphicRecords,
    await text(manifest.object_graphics.file),
  );
  decodedContent.graphicReferences = graphicReferences(decodedContent.graphicRecords);
  decodedContent.scenePrograms = place(sceneListRecords, await text(manifest.scene_lists.file));
  decodedContent.menuTexts = place(menuTextRecords, originalMenus);
  decodedContent.cycleRecords = place(
    paletteCycleRecords,
    await text(manifest.palette_cycles.file),
  );
  const roomLayout = place(roomRecords, await text(manifest.rooms.file));
  decodedContent.actors = place(actorRecords, await text(manifest.actors.file));
  decodedContent.kinds = place(kindRecords, await text(manifest.kinds.file));
  decodedContent.motionRecords = place(actionRecords, await text(manifest.actions.file));
  decodedContent.pictures = place(pictureRecords, await text(manifest.pictures.file));
  decodedContent.pictureReferences = pictureReferences(decodedContent.pictures);
  const topicNames = place(topicWords, await text(manifest.topics.file));
  const sound = await text(manifest.sound.file);
  const samples = {};
  for (const [n, s] of (sound.samples ?? []).entries())
    samples[s.file] = readWav(await readFile(s.file), n);
  decodedContent.soundDirectories = place(soundLayout, sound, samples);
  // The sets the sequencer plays (src/audio/sequencer.mjs).
  decodedContent.soundSets = soundSets(sound, samples);
  decodedContent.portraits = place(portraitRecords, await text(manifest.portraits.file));
  decodedContent.paletteRanges = [
    ...paletteRanges,
    ...decodedContent.portraits.map((row) => row.colours),
    ...decodedContent.cycleRecords.colours,
  ].sort((a, b) => a.token - b.token);
  decodedContent.dialogContent = {
    dialogs: place(dialogRecords, await text(manifest.dialogs.file), decodedContent.portraits),
    portraits: decodedContent.portraits,
    music: decodedContent.tableRecords.get('dialog_music'),
    menu: decodedContent.tableRecords.get('dialog_menu_items').filter(Boolean).map(textReference),
    topicNames: topicNames.map(textReference),
  };
  decodedContent.runnerRows = place(runnerRecords, await text(manifest.runners.file));
  decodedContent.runnerReferences = bankedReferenceCodec(
    decodedContent.runnerRows.map((row) => row.record),
  );
  decodedContent.soundDriver = place(spcDriverBytes, await text(manifest.spc_driver.file));
  decodedContent.matrixContent = place(matrixTextRecords, originalMatrix);
  const glyphs = place(fontGlyphs, readBmp(await readFile(manifest.font.file)));
  // Edits and packed-run preparation below read original bytes past stream ends
  // (their word fetches).
  const originals = await text(ORIGINAL_BYTES_FILE);
  fillOriginalBytes(store, originals);
  place(applyRoomTileEdits, store, await text(ROOM_TILE_EDITS_FILE), tiles, bitsFor);
  place(applyCharacterEdits, store, await text(CHARACTER_EDITS_FILE), lz, lzSheets, bitsFor);
  place(applyMapEdits, store, await text(MAP_EDITS_FILE), lz, bitsFor);
  const sceneEdits = await text(SCENE_EDITS_FILE);
  decodedContent.sceneSources = place(applySceneEdits, store, sceneEdits, lz, scenes, bitsFor);
  for (const edit of sceneEdits.edits)
    decodedContent.sceneRows.find((row) => row.address === edit.address).backdrop = parseInt(
      edit.backdrop,
      HEX_RADIX,
    );
  const sources = (streams) => streams.map((stream) => requireRomAddress(stream.address));
  decodedContent.roomTileSources = sources(tiles.streams).map((cpu) => cpu - 2);
  const prepare = (streams, length, keep) =>
    preparePackedRuns(store.read8, decodedContent.tables, streams, length, keep);
  decodedContent.packedStreams = new Map([
    ...prepare(sources(lz.streams), null, SNAPSHOT_SOURCES),
    ...prepare(decodedContent.roomTileSources, STREAM_BYTES),
  ]);
  decodedContent.streamReferences = bankedReferenceCodec([...decodedContent.packedStreams.keys()]);
  return {
    rom: originalByteMap(store, originals),
    sources: keepSources ? store : null,
    textEdits,
    gameContent: {
      ...decodedContent,
      roomLayout,
      fontGlyphs: glyphs,
    },
  };
}
