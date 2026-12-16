// The full cartridge image for tools: the product loader (src/data/cartridge.mjs) plus
// the placements whose bytes the product never reads: the header and vectors, the lookup
// tables, the script bytecode and its tables, the unreferenced scripts, the character
// sheets, the pictures, the action data, the rooms, the texts, the object types and graphics, the
// tilesets, the sound data and driver, the dialogs, portraits, topics and runners, the
// actors, kinds, scene lists and palette cycles, the menu and Matrix texts, the font, the
// raw bytes, the palettes, the fillers, the room tile and LZ streams with the scene table
// and the room tile pointer table (docs/READABLE-GAME.md, steps 437 to 451).
import { decodeReference } from '../src/content/reference-codec.mjs';
import { loadCartridge } from '../src/data/cartridge.mjs';
import { ROM_SIZE } from '../src/vm/memory.mjs';
import { cartridgeImage } from './cartridge-image.mjs';
import { placeHeader } from './image-header.mjs';
import { placeOrphanScripts } from './image-orphan-scripts.mjs';
import { placeScriptBytes } from './image-scripts.mjs';
import {
  placeDialogBytes,
  placePortraitBytes,
  placeRunnerBytes,
  placeTopicBytes,
} from './image-dialogs.mjs';
import {
  placeActorBytes,
  placeKindBytes,
  placePalettes,
  placePaletteCycles,
  placeSceneLists,
} from './image-world.mjs';
import { placeFontBytes, placeMatrixTextBytes, placeMenuTextBytes } from './image-texts.mjs';
import { placeRaw } from './image-raw.mjs';
import { placeTableBytes } from './image-tables.mjs';
import { placeFillers } from './image-fillers.mjs';
import { placeSourceBytes, placeTileTable } from './image-streams.mjs';
import { placeSound, placeSpcDriverBytes } from './image-sound.mjs';
import { soundLayout } from './sound-layout.mjs';
import { spcDriverBytes } from './spc-driver.mjs';
import { readWav } from '../src/audio/brr.mjs';
import {
  placeActionBytes,
  placeCharacterBytes,
  placeObjectGraphicBytes,
  placeObjectTypeBytes,
  placePictureBytes,
  placeRoomBytes,
  placeTextBytes,
  placeTilesetBytes,
} from './image-content.mjs';

const json = async (readFile, name) => JSON.parse(new TextDecoder().decode(await readFile(name)));

// The same arguments as loadCartridge; originalOnly returns the product view unchanged.
export async function loadFullCartridge(readFile, onProgress, { originalOnly = false } = {}) {
  const cartridge = await loadCartridge(readFile, onProgress, { keepSources: !originalOnly });
  if (originalOnly) return cartridge;
  const { gameContent, sources } = cartridge;
  const present = new Uint8Array(ROM_SIZE),
    rom = cartridgeImage(new Uint8Array(ROM_SIZE), present);
  Object.assign(cartridge, { rom, present, sources: null });
  placeSourceBytes(rom, present, sources);
  placeTableBytes(rom, present, {
    tables: gameContent.tables,
    animationWords: gameContent.tableRecords.get('matrix_animations'),
  });
  placeCharacterBytes(rom, present, gameContent.characterSources);
  placePictureBytes(rom, present, gameContent.pictures);
  placeObjectTypeBytes(rom, present, gameContent.objectRecords);
  placeObjectGraphicBytes(rom, present, gameContent.graphicRecords);
  const manifest = await json(readFile, 'vm-cartridge.json');
  placeTilesetBytes(rom, present, gameContent.tilesetRecords);
  const sound = await json(readFile, manifest.sound.file),
    samples = {};
  for (const [n, sample] of sound.samples.entries())
    samples[sample.file] = readWav(await readFile(sample.file), n);
  // The SNES forms of the sound content (tools only): the driver lists of every set
  // and the driver bytes, for the reference player and the image.
  cartridge.soundForms = {
    directories: soundLayout(sound, samples),
    driver: spcDriverBytes(await json(readFile, manifest.spc_driver.file)),
  };
  placeSound(rom, present, sound, samples);
  placeSpcDriverBytes(rom, present, cartridge.soundForms.driver);
  placeMenuTextBytes(rom, present, gameContent.menuTexts);
  placeMatrixTextBytes(rom, present, gameContent.matrixContent);
  placeFontBytes(rom, present, gameContent.fontGlyphs);
  placeRaw(rom, present, await json(readFile, manifest.raw.file));
  placePalettes(rom, present, await json(readFile, manifest.palettes.file));
  placeFillers(rom, present, await json(readFile, manifest.fillers.file));
  placeTileTable(rom, present, await json(readFile, manifest.tiles.file));
  placeActorBytes(rom, present, gameContent.actors);
  placeKindBytes(rom, present, gameContent.kinds);
  placeSceneLists(rom, present, await json(readFile, manifest.scene_lists.file));
  placePaletteCycles(rom, present, await json(readFile, manifest.palette_cycles.file));
  placePortraitBytes(rom, present, gameContent.portraits);
  // Topic names are text references (step 478); the image holds their original ids.
  placeTopicBytes(
    rom,
    present,
    gameContent.dialogContent.topicNames.map((reference) =>
      decodeReference(gameContent.textReferences, reference),
    ),
  );
  placeDialogBytes(rom, present, await json(readFile, manifest.dialogs.file));
  placeRunnerBytes(
    rom,
    present,
    gameContent.runnerRows,
    await json(readFile, manifest.runners.file),
  );
  placeTextBytes(rom, present, await json(readFile, manifest.texts.file));
  placeRoomBytes(rom, present, gameContent.roomLayout, await json(readFile, manifest.rooms.file));
  placeActionBytes(
    rom,
    present,
    gameContent.motionRecords,
    await json(readFile, manifest.actions.file),
  );
  const scripts = await json(readFile, manifest.scripts.file);
  placeScriptBytes(rom, present, manifest.scripts, scripts);
  placeHeader(rom, present, (await json(readFile, manifest.header.file)).header);
  placeOrphanScripts(
    rom,
    present,
    await json(readFile, manifest.orphan_scripts.file),
    manifest.scripts,
    scripts,
  );
  return cartridge;
}
