import { SCENE_TILE_WORK_OWNER } from '../platform/scene-tile-work.mjs';
import { SCENE_WALL_OWNER } from '../platform/scene-wall-buffers.mjs';
import { SPRITE_OCCLUSION_OWNER } from '../platform/sprite-occlusion-buffers.mjs';
import { SCENE_STACK_OWNER } from '../platform/scene-stack-buffers.mjs';
import { SCENE_MAP_OWNER } from '../platform/scene-map-buffers.mjs';
// The registry of independent state owners over the old workspace layout. Each owner
// holds named fields (schema: { count, bytes, stride }; bases in state-layout.mjs) in its own typed arrays
// from the first access to a store on (work-owner.mjs). The byte boundary (objects.mjs)
// routes owned bytes here, workspace words resolve to these arrays, and the diagnostic
// projection (tools/to-wram.mjs) writes them back to their layout. A new owner is added
// here only; owners must not overlap (the object table is separate).
import { STATE_LAYOUT } from './state-layout.mjs';
import {
  COLLISION_FIELDS,
  collisionTable,
  detachCollisionStorage,
  collisionByte,
  setCollisionByte,
} from './collision.mjs';
import {
  CAMERA_MAP_FIELDS,
  cameraMaps,
  detachCameraMaps,
  cameraMapByte,
  setCameraMapByte,
} from './camera-maps.mjs';
import {
  WINDOW_TEXT_FIELDS,
  windowsText,
  detachWindowsText,
  windowTextByte,
  setWindowTextByte,
} from './windows-text.mjs';
import { WINDOW_BUFFER_OWNER } from '../platform/window-buffers.mjs';
import { MAP_EDGE_OWNER } from '../platform/map-edge-buffers.mjs';
import { SCREEN_SHADOW_OWNER } from '../platform/screen-shadows.mjs';
import { FRAME_REQUEST_OWNER } from '../platform/frame-requests.mjs';
import { SHARED_OBJECT_RECORD_OWNER } from '../platform/shared-object-records.mjs';
import { TRANSFER_BUFFER_OWNER } from '../platform/transfer-buffers.mjs';
import { PALETTE_BUFFER_OWNER } from '../platform/palette-buffers.mjs';
import { WINDOW_EDGE_OWNER } from '../platform/window-edges.mjs';
import { COMBAT_FIELDS, combatState, detachCombat, combatByte, setCombatByte } from './combat.mjs';
import {
  SCENE_ROOM_FIELDS,
  sceneRoomState,
  detachSceneRoom,
  sceneRoomByte,
  setSceneRoomByte,
} from './scene-room.mjs';
import {
  FRONTEND_FIELDS,
  frontendState,
  detachFrontend,
  frontendByte,
  setFrontendByte,
} from './frontend.mjs';
import { MATRIX_FIELDS, matrixState, detachMatrix, matrixByte, setMatrixByte } from './matrix.mjs';
import {
  SPRITE_BUFFER_FIELDS,
  detachSpriteBuffer,
  spriteBufferByte,
  setSpriteBufferByte,
  projectSpriteBuffer,
  restoreSpriteBuffer,
} from '../platform/sprite-buffer.mjs';
import {
  OBJECT_WORK_FIELDS,
  objectWork,
  detachObjectWork,
  objectWorkByte,
  setObjectWorkByte,
} from './object-work.mjs';
import {
  SCRATCH_SLOT_FIELDS,
  scratchSlots,
  detachScratchSlots,
  scratchSlotByte,
  setScratchSlotByte,
} from './scratch-slots.mjs';
import {
  UNPACKING_FIELDS,
  unpackingWork,
  detachUnpackingWork,
  unpackingWorkByte,
  setUnpackingWorkByte,
} from './unpacking-work.mjs';
import {
  AUDIO_WORK_FIELDS,
  audioWork,
  detachAudioWork,
  audioWorkByte,
  setAudioWorkByte,
} from './audio-work.mjs';
import {
  SERVICE_POINTER_FIELDS,
  servicePointers,
  detachServicePointers,
  servicePointerByte,
  setServicePointerByte,
} from './service-pointers.mjs';

// Each owner's layout (work RAM bases) comes from state-layout.mjs by its name.
const owner = (name, schema, table, detach, byte, setByte) =>
  Object.freeze({ name, schema, layout: STATE_LAYOUT[name], table, detach, byte, setByte });

// In the byte boundary's routing order.
export const STATE_OWNERS = Object.freeze([
  owner(
    'collision',
    COLLISION_FIELDS,
    collisionTable,
    detachCollisionStorage,
    collisionByte,
    setCollisionByte,
  ),
  owner(
    'cameraMaps',
    CAMERA_MAP_FIELDS,
    cameraMaps,
    detachCameraMaps,
    cameraMapByte,
    setCameraMapByte,
  ),
  owner(
    'windowsText',
    WINDOW_TEXT_FIELDS,
    windowsText,
    detachWindowsText,
    windowTextByte,
    setWindowTextByte,
  ),
  SHARED_OBJECT_RECORD_OWNER,
  FRAME_REQUEST_OWNER,
  TRANSFER_BUFFER_OWNER,
  PALETTE_BUFFER_OWNER,
  WINDOW_BUFFER_OWNER, // the window map and text mask, a platform layout
  SCENE_MAP_OWNER,
  SCENE_STACK_OWNER,
  SCENE_WALL_OWNER,
  SPRITE_OCCLUSION_OWNER, // the sprite pass's occlusion masks and tiles, a platform layout
  SCENE_TILE_WORK_OWNER,
  MAP_EDGE_OWNER, // the camera's map edges, a platform layout
  SCREEN_SHADOW_OWNER, // the layer and program shadows, a platform layout
  WINDOW_EDGE_OWNER, // the dialog's window edge table, a platform layout
  owner('combat', COMBAT_FIELDS, combatState, detachCombat, combatByte, setCombatByte),
  owner(
    'sceneRoom',
    SCENE_ROOM_FIELDS,
    sceneRoomState,
    detachSceneRoom,
    sceneRoomByte,
    setSceneRoomByte,
  ),
  owner('frontend', FRONTEND_FIELDS, frontendState, detachFrontend, frontendByte, setFrontendByte),
  owner('matrix', MATRIX_FIELDS, matrixState, detachMatrix, matrixByte, setMatrixByte),
  // The sprite list holds neutral fields; its old buffer bytes are the platform's OAM
  // form, which the projection writes and restores as a whole.
  Object.freeze({
    ...owner(
      'sprites',
      SPRITE_BUFFER_FIELDS,
      detachSpriteBuffer,
      detachSpriteBuffer,
      spriteBufferByte,
      setSpriteBufferByte,
    ),
    project: projectSpriteBuffer,
    restore: restoreSpriteBuffer,
  }),
  owner(
    'objectWork',
    OBJECT_WORK_FIELDS,
    objectWork,
    detachObjectWork,
    objectWorkByte,
    setObjectWorkByte,
  ),
  owner(
    'scratchSlots',
    SCRATCH_SLOT_FIELDS,
    scratchSlots,
    detachScratchSlots,
    scratchSlotByte,
    setScratchSlotByte,
  ),
  owner(
    'unpacking',
    UNPACKING_FIELDS,
    unpackingWork,
    detachUnpackingWork,
    unpackingWorkByte,
    setUnpackingWorkByte,
  ),
  owner('audio', AUDIO_WORK_FIELDS, audioWork, detachAudioWork, audioWorkByte, setAudioWorkByte),
  owner(
    'servicePointers',
    SERVICE_POINTER_FIELDS,
    servicePointers,
    detachServicePointers,
    servicePointerByte,
    setServicePointerByte,
  ),
]);

// Detach every registered owner of the store (the object table is detached separately).
export function detachStateOwners(wram) {
  for (const { detach } of STATE_OWNERS) detach(wram);
}
