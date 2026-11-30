import { createObject as createLiftedObject } from '../game/object-create.mjs';

// 80:A835: use the same completion result as explicit game creation requests.
export const createObjectNative = (a) => createLiftedObject(a.mem, a);
