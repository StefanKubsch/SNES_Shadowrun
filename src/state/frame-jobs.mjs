// Pending frame transfers over shared named owners: the palette lists of the scene
// owner (palettes.mjs) and the VRAM upload records (matrix.mjs). Request
// acknowledgement stays with its caller, after output. Presentation buffers and
// encoded pointers remain bridges.
import * as W from '../data/wram.mjs';
import { workspaceWord, workspaceByte } from './workspace-words.mjs';
import { paletteState } from './palettes.mjs';
import { uploadRecordWord } from './matrix.mjs';
import { BYTE_MASK } from '../constants/bits.mjs';
import { dataBankWord } from '../system/data-bank.mjs';
import { objectListWordField } from './object-lists.mjs';
import { objectWork } from './object-work.mjs';
import { ownedField } from './named-fields.mjs';
import { cameraMaps } from './camera-maps.mjs';
import { combatState } from './combat.mjs';
import { sceneRoomState } from './scene-room.mjs';
import { windowsText } from './windows-text.mjs';
const PORTRAIT_POINTER = 0xf6,
  PORTRAIT_BANK = 0xf8;
export const FRAME_BUFFERS = Object.freeze({
  sprites: W.OAM_BUFFER,
  windowMap: W.WINDOW_MAP_BUFFER,
  textMask: W.TEXT_MASK_BUFFER,
  pictureBytes: W.VRAM_UPLOAD_BYTES,
});
const WORDS = {
  portraitPointer: PORTRAIT_POINTER,
};
// Upload requests and their sizes in their owners: [owner, field, index].
const OWNED = {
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
  tileAddress: [windowsText, 'tileAddress'],
  mapUpload: [windowsText, 'mapUpload'],
  bufferUpload: [windowsText, 'bufferUpload'],
  bufferReadback: [windowsText, 'bufferReadback'],
  bufferBytes: [windowsText, 'bufferBytes'],
  bufferAddress: [windowsText, 'bufferAddress'],
};
const BYTES = {
  gloveX: W.GLOVE_SCREEN_X,
  gloveY: W.GLOVE_SCREEN_Y,
  portraitBank: PORTRAIT_BANK,
  portraitColour: W.PORTRAIT_PALETTE_START,
};
// Script queries read a full bus word before keeping the coordinate byte.
export const readGloveScreenWord = (mem, axis) => dataBankWord(mem, BYTES[axis]);
const states = new WeakMap();
export function frameJobsState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const palettes = paletteState(wram);
  state = Object.defineProperties(
    {
      // Palette list entries at word offsets; a cycle step's colour is the low byte
      // of its slot's direction word.
      objectPalette: (offset) => palettes.readUpload(offset),
      scenePalette: (offset) => palettes.readSceneList(offset),
      cycleColour: (offset) => palettes.readCycleDirection(offset) & BYTE_MASK,
      // A VRAM upload record at a word offset; its bank is the low byte.
      pictureBank: (offset) => uploadRecordWord(wram, 'banks', offset) & BYTE_MASK,
      pictureSource: (offset) => uploadRecordWord(wram, 'sources', offset),
      pictureAddress: (offset) => uploadRecordWord(wram, 'addresses', offset),
    },
    {
      jobs: objectListWordField(wram, W.NMI_JOB_LISTS),
      uploadIndex: ownedField(wram, objectWork, 'uploadIndex'),
      ...Object.fromEntries(
        Object.entries(WORDS).map(([name, at]) => [name, workspaceWord(wram, at)]),
      ),
      ...Object.fromEntries(
        Object.entries(OWNED).map(([name, [owner, field, index = 0]]) => [
          name,
          ownedField(wram, owner, field, index),
        ]),
      ),
      ...Object.fromEntries(
        Object.entries(BYTES).map(([name, at]) => [name, workspaceByte(wram, at)]),
      ),
    },
  );
  states.set(wram, state);
  return state;
}
