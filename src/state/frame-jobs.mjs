// Pending frame transfers over shared named owners: the palette lists of the scene
// owner (palettes.mjs) and the VRAM upload records (matrix.mjs). Request
// acknowledgement stays with its caller, after output. Presentation buffers and
// encoded pointers remain bridges.
import * as W from '../data/wram.mjs';
import { workspaceMemory } from './workspace.mjs';
import { workspaceWord, workspaceByte } from './workspace-words.mjs';
import { paletteState } from './palettes.mjs';
import { uploadRecordWord } from './matrix.mjs';
import { BYTE_MASK } from '../constants/bits.mjs';
import { dataBankWord } from '../system/data-bank.mjs';
import { objectListWordField } from './object-lists.mjs';
import { objectWork } from './object-work.mjs';
import { ownedField } from './named-fields.mjs';
const PORTRAIT_POINTER = 0xf6,
  PORTRAIT_BANK = 0xf8;
export const FRAME_BUFFERS = Object.freeze({
  sprites: W.OAM_BUFFER,
  windowMap: W.WINDOW_MAP_BUFFER,
  textMask: W.TEXT_MASK_BUFFER,
  pictureBytes: W.VRAM_UPLOAD_BYTES,
});
const WORDS = {
  mapHeld: W.MAP_UPLOAD_HELD,
  gloveKind: W.GLOVE_KIND,
  glovePicture: W.GLOVE_LIMIT_KIND,
  sceneUpload: W.SCENE_PALETTE_UPLOAD,
  sceneCount: W.SCENE_PALETTE_COUNT,
  backdrop: W.SCENE_BACKDROP,
  objectPaletteBytes: W.PALETTE_UPLOAD_LIST_BYTES,
  cyclePointer: W.PALETTE_REQUEST_POINTER,
  cycleSlot: W.PALETTE_REQUEST_SLOT,
  cycleBytes: W.PALETTE_BYTES,
  portraitRequest: W.PORTRAIT_DMA_REQUEST,
  portraitPointer: PORTRAIT_POINTER,
  tileUpload: W.TEXT_TILE_UPLOAD,
  tileBytes: W.TEXT_TILE_UPLOAD_BYTES,
  tileAddress: W.TEXT_TILE_UPLOAD_ADDRESS,
  mapUpload: W.TEXT_MAP_UPLOAD,
  bufferUpload: W.TEXT_BUFFER_UPLOAD,
  bufferReadback: W.TEXT_BUFFER_READBACK,
  bufferBytes: W.TEXT_BUFFER_BYTES,
  bufferAddress: W.TEXT_BUFFER_VRAM_ADDRESS,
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
  const raw = workspaceMemory(wram),
    palettes = paletteState(wram);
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
        Object.entries(WORDS).map(([name, at]) => [name, workspaceWord(raw, at)]),
      ),
      ...Object.fromEntries(
        Object.entries(BYTES).map(([name, at]) => [name, workspaceByte(wram, at)]),
      ),
    },
  );
  states.set(wram, state);
  return state;
}
