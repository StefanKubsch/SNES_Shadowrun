// Pending frame transfers over shared named owners: the palette lists of the scene
// owner (palettes.mjs) and the VRAM upload records (matrix.mjs). Request
// acknowledgement stays with its caller, after output. Presentation buffers and
// encoded pointers remain bridges.
import * as W from '../data/wram.mjs';
import { paletteState } from './palettes.mjs';
import { uploadRecordWord } from '../platform/transfer-buffers.mjs';
import { objectListWordField } from './object-lists.mjs';
import { objectWork } from './object-work.mjs';
import { ownedField, ownedByte } from './named-fields.mjs';
import { cameraMaps } from './camera-maps.mjs';
import { combatState } from './combat.mjs';
import { sceneRoomState } from './scene-room.mjs';
import { windowsText } from './windows-text.mjs';
import { servicePointers } from './service-pointers.mjs';
// Upload requests and their sizes in their owners: [owner, field, index].
const OWNED = {
  portraitPointer: [servicePointers, 'portraitOffset'],
  portraitBank: [servicePointers, 'portraitBank'],
  mapHeld: [cameraMaps, 'uploadHeld'],
  gloveKind: [combatState, 'gloveKind'],
  glovePicture: [combatState, 'gloveLimitKind'],
  sceneUpload: [sceneRoomState, 'paletteUpload'],
  sceneCount: [sceneRoomState, 'paletteCount'],
  backdrop: [sceneRoomState, 'backdrop'],
  objectPaletteBytes: [sceneRoomState, 'objectPaletteBytes'],
  cyclePointer: [sceneRoomState, 'paletteRequestPointer'],
  cycleSlot: [sceneRoomState, 'paletteRequestSlot'],
  cycleBytes: [sceneRoomState, 'paletteBytes'],
  portraitRequest: [windowsText, 'portraitRequest'],
  tileUpload: [windowsText, 'tileUpload'],
  tileBytes: [windowsText, 'tileBytes'],
  clearTile: [windowsText, 'clearTile'],
  mapUpload: [windowsText, 'mapUpload'],
  bufferUpload: [windowsText, 'bufferUpload'],
  bufferReadback: [windowsText, 'bufferReadback'],
  bufferBytes: [windowsText, 'bufferBytes'],
  bufferTile: [windowsText, 'bufferTile'],
};
const states = new WeakMap();
export function frameJobsState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const palettes = paletteState(wram);
  state = Object.defineProperties(
    {
      // Palette list entries and a cycle slot's direction word at word offsets.
      objectPalette: (offset) => palettes.readUpload(offset),
      scenePalette: (offset) => palettes.readSceneList(offset),
      cycleDirection: (offset) => palettes.readCycleDirection(offset),
      // A VRAM upload record at a word offset: the object character and the tile slot
      // position.
      pictureCharacter: (offset) => uploadRecordWord(wram, 'sources', offset),
      pictureSlot: (offset) => uploadRecordWord(wram, 'addresses', offset),
    },
    {
      jobs: objectListWordField(wram, W.NMI_JOB_LISTS),
      uploadIndex: ownedField(wram, objectWork, 'uploadIndex'),
      ...Object.fromEntries(
        Object.entries(OWNED).map(([name, [owner, field, index = 0]]) => [
          name,
          ownedField(wram, owner, field, index),
        ]),
      ),
      // The glove's screen coordinates are the high bytes of its fixed-point position.
      gloveX: ownedByte(wram, combatState, 'gloveX', 0, 1),
      gloveY: ownedByte(wram, combatState, 'gloveY', 0, 1),
      portraitColour: ownedByte(wram, windowsText, 'portraitPaletteStart', 0, 0),
    },
  );
  states.set(wram, state);
  return state;
}
