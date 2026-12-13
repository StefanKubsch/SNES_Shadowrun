import { screenShadows } from '../platform/screen-shadows.mjs';
import { frameRequests } from '../platform/frame-requests.mjs';
// Room/scene transitions over the existing saved, camera and display owners.
// The room list cursors are service pointers (service-pointers.mjs). The start words
// share the direct page words the camera and the zone search use in turn, as in the
// original (ROOM-ENTRY-LIFT.md), named by their owners.
import { cameraMaps } from './camera-maps.mjs';
import { servicePointer } from './service-pointers.mjs';
import { audioWork } from './audio-work.mjs';
import * as W from '../data/wram.mjs';
import { WORD_MASK } from '../constants/bits.mjs';
import { ownedField, joinedWord } from './named-fields.mjs';
import { objectWork } from './object-work.mjs';
import { scratchSlotField } from './scratch-slots.mjs';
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
// The start words at direct page 11, 14, 17 and 1A: three object work words and the
// scratch slot at 1A.
const ROOM_START_WORDS = Object.freeze({
  startDirection: (wram) => ownedField(wram, objectWork, 'pointerOffset'),
  startX: (wram) => ownedField(wram, objectWork, 'tileCount'),
  startY: (wram) => ownedField(wram, objectWork, 'slotChange'),
  startHeight: (wram) => scratchSlotField(wram, 0x1a),
});
const states = new WeakMap();
export function roomTransitionState(wram) {
  let state = states.get(wram);
  if (state) return state;
  const descriptors = {},
    field = (schema, owner, name) => ownedField(wram, owner, name);
  for (const [name, word] of Object.entries(ROOM_START_WORDS)) descriptors[name] = word(wram);
  for (const name of [
    'room',
    'storyStage',
    'request',
    'argument',
    'reload',
    'exit',
    'playerObject',
  ])
    descriptors[name] = field(SCENE_ROOM_FIELDS, sceneRoomState, name);
  descriptors.paletteUpload = ownedField(wram, frameRequests, 'paletteUpload');
  for (const name of ['fade', 'fadeFrames'])
    descriptors[name] = field(FRONTEND_FIELDS, frontendState, name);
  for (const name of ['fightIndex', 'firstRemoval', 'fightUnread', 'harmlessHits', 'fightMusic'])
    descriptors[name] = field(COMBAT_FIELDS, combatState, name);
  descriptors.brightness = ownedField(wram, screenShadows, 'brightness');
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
  state = Object.defineProperties(
    {
      camera: cameraState(wram),
      header: servicePointer(wram, 'roomHeader'),
      actorsEnd: servicePointer(wram, 'roomActorsEnd'),
      scriptList: servicePointer(wram, 'roomScriptList'),
      points: servicePointer(wram, 'points'),
      sight: servicePointer(wram, 'sight'),
    },
    descriptors,
  );
  states.set(wram, state);
  return state;
}
