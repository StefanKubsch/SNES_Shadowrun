// Interned scene tile triples and their free/hash lists share one presentation
// owner. Camera edge reads continue into stackFirst; all users see the live words.
import * as W from '../data/wram.mjs';
import { wordBuffers } from './word-buffers.mjs';

const words = (last) => Object.freeze({ count: (last + 2) / 2, bytes: 2 });
const STACK = words(W.TILE_STACK_LAST);
export const SCENE_STACK_FIELDS = Object.freeze({
  stackFirst: STACK,
  stackSecond: STACK,
  stackThird: STACK,
  stackNext: STACK,
  stackPrevious: STACK,
  stackUses: STACK,
  stackFree: STACK,
  stackHeads: words(W.TILE_STACK_HEAD_LAST),
});
export const SCENE_STACK_LAYOUT = Object.freeze({
  stackFirst: W.TILE_STACK_FIRST,
  stackSecond: W.TILE_STACK_SECOND,
  stackThird: W.TILE_STACK_THIRD,
  stackNext: W.TILE_STACK_NEXT,
  stackPrevious: W.TILE_STACK_PREVIOUS,
  stackUses: W.TILE_STACK_USES,
  stackFree: W.TILE_STACK_FREE,
  stackHeads: W.TILE_STACK_HEADS - W.WRAM,
});
const owner = wordBuffers(SCENE_STACK_FIELDS, SCENE_STACK_LAYOUT);
export const sceneStacks = owner.table,
  detachSceneStacks = owner.detach;
export const SCENE_STACK_OWNER = Object.freeze({ name: 'sceneStacks', ...owner });
