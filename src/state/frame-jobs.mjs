import { frameRequests } from '../platform/frame-requests.mjs';
// Pending frame transfers over platform mailboxes and palette/picture record views.
// Request acknowledgement stays with its caller, after output; shared game fields
// remain authoritative for record bytes that have another meaning in the Matrix.
import * as W from '../data/wram.mjs';
import { paletteState } from './palettes.mjs';
import { uploadRecordWord } from '../platform/transfer-buffers.mjs';
import { objectListWordField } from './object-lists.mjs';
import { objectWork } from './object-work.mjs';
import { ownedField, ownedByte } from './named-fields.mjs';
import { cameraMaps } from './camera-maps.mjs';
import { combatState } from './combat.mjs';
import { sceneRoomState } from './scene-room.mjs';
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
  portraitRequest: [frameRequests, 'portraitRequest'],
  tileUpload: [frameRequests, 'tileUpload'],
  tileBytes: [frameRequests, 'tileBytes'],
  clearTile: [frameRequests, 'clearTile'],
  mapUpload: [frameRequests, 'mapUpload'],
  bufferUpload: [frameRequests, 'bufferUpload'],
  bufferReadback: [frameRequests, 'bufferReadback'],
  bufferBytes: [frameRequests, 'bufferBytes'],
  bufferTile: [frameRequests, 'bufferTile'],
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
      portraitColour: ownedByte(wram, frameRequests, 'portraitPaletteStart', 0, 0),
    },
  );
  states.set(wram, state);
  return state;
}
