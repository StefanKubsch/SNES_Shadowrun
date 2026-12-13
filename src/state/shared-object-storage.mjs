// Object animation state and Matrix copy records share these arrays. The platform
// projects the two shared fields; game code retains all animation decisions.
import { workOwner } from './work-owner.mjs';
import { STATE_LAYOUT } from './state-layout.mjs';
const layout = STATE_LAYOUT.objects,
  count = (layout.pictureChange - layout.frameCount) / Uint16Array.BYTES_PER_ELEMENT;
const schema = Object.fromEntries(
  Object.keys(layout).map((name) => [name, { count, bytes: 2, stride: 2 }]),
);
export const SHARED_OBJECT_FIELDS = Object.freeze({
  frameCount: schema.frameCount,
  pictureChange: schema.pictureChange,
});
export const OBJECT_STORAGE = workOwner(schema, layout);
export const GAME_OBJECT_SCHEMA = Object.fromEntries(
  Object.entries(schema).filter(([name]) => !(name in SHARED_OBJECT_FIELDS)),
);
