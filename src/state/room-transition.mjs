// Room/scene transitions over the existing saved, camera and display owners.
// Encoded room-list cursors and shared start/camera scratch remain compatibility
// bridges until content and presentation are migrated.
import { cameraMaps } from './camera-maps.mjs';
import { servicePointers } from './service-pointers.mjs';
import { audioWork } from './audio-work.mjs';
import * as W from '../data/wram.mjs';
import { WORD_BITS, WORD_MASK } from '../constants/bits.mjs';
import { workspaceWord, workspaceByte } from './workspace-words.mjs';
import { ownedField, joinedWord } from './named-fields.mjs';
import { SCENE_ROOM_FIELDS, sceneRoomState } from './scene-room.mjs';
import { COMBAT_FIELDS, combatState } from './combat.mjs';
import { FRONTEND_FIELDS, frontendState } from './frontend.mjs';
import { MATRIX_FIELDS, matrixState } from './matrix.mjs';
import { WINDOW_TEXT_FIELDS, windowsText } from './windows-text.mjs';
import { cameraState } from './camera.mjs';
export const TRANSITION_REQUESTS = Object.freeze({
  none: WORD_MASK,
  roomOnly: W.SCENE_REQUEST_ROOM_ONLY,
  matrix: W.SCENE_REQUEST_MATRIX,
});
export const ROOM_CAMERA_LIMITS = Object.freeze({ x: W.CAMERA_X_MAX, y: W.CAMERA_Y_MAX });
export const EMPTY_ROOM_FIGHT_LIST = W.EMPTY_LIST;
const ROOM_SCRATCH = {
  startDirection: 0x11,
  startX: 0x14,
  startY: 0x17,
  startHeight: 0x1a,
};
const ROOM_CURSORS = { header: 0x86, actorsEnd: 0x9a, scriptList: 0x9d };
const states = new WeakMap();
export function roomTransitionState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const descriptors = {},
    field = (schema, owner, name) => ownedField(wram, owner, name);
  for (const [name, at] of Object.entries(ROOM_SCRATCH))
    descriptors[name] = workspaceWord(wram, at);
  for (const name of [
    'room',
    'storyStage',
    'request',
    'argument',
    'reload',
    'exit',
    'playerObject',
    'paletteUpload',
  ])
    descriptors[name] = field(SCENE_ROOM_FIELDS, sceneRoomState, name);
  for (const name of ['fade', 'fadeFrames', 'brightness'])
    descriptors[name] = field(FRONTEND_FIELDS, frontendState, name);
  for (const name of ['fightIndex', 'firstRemoval', 'fightUnread', 'harmlessHits', 'fightMusic'])
    descriptors[name] = field(COMBAT_FIELDS, combatState, name);
  descriptors.dialogWindow = field(WINDOW_TEXT_FIELDS, windowsText, 'dialogWindow');
  descriptors.deckerRecord = field(MATRIX_FIELDS, matrixState, 'deckerRecord');
  descriptors.deckerHealth = field(MATRIX_FIELDS, matrixState, 'deckerHealth');
  // The camera box pointer's three bytes, read as words from its first and second.
  const box = (index) => ownedField(wram, cameraMaps, 'box', index);
  descriptors.cameraBox = joinedWord(box(0), box(1));
  descriptors.cameraBoxHigh = joinedWord(box(1), box(2));
  descriptors.cameraBoxBank = box(2);
  descriptors.currentMusic = ownedField(wram, audioWork, 'music');
  descriptors.mapUploadHeld = ownedField(wram, cameraMaps, 'uploadHeld');
  const options = field(FRONTEND_FIELDS, frontendState, 'options');
  descriptors.restoreMusic = { get: () => (options.get() & W.OPTION_MUSIC_RESTORE) !== 0 };
  const cursor = (at) => {
    const pointer = Object.defineProperties(
      {},
      {
        offset: workspaceWord(wram, at),
        bank: workspaceByte(wram, at + 2),
      },
    );
    Object.defineProperty(pointer, 'address', {
      get: () => pointer.offset | (pointer.bank << WORD_BITS),
    });
    return pointer;
  };
  // The point and sight list cursors of the service pointer owner.
  const servicePointer = (name) => {
    const pointer = Object.defineProperties(
      {},
      {
        offset: ownedField(wram, servicePointers, name + 'Offset'),
        bank: ownedField(wram, servicePointers, name + 'Bank'),
      },
    );
    Object.defineProperty(pointer, 'address', {
      get: () => pointer.offset | (pointer.bank << WORD_BITS),
    });
    return pointer;
  };
  state = Object.defineProperties(
    {
      camera: cameraState(wram),
      header: cursor(ROOM_CURSORS.header),
      actorsEnd: cursor(ROOM_CURSORS.actorsEnd),
      scriptList: cursor(ROOM_CURSORS.scriptList),
      points: servicePointer('points'),
      sight: servicePointer('sight'),
    },
    descriptors,
  );
  states.set(wram, state);
  return state;
}
