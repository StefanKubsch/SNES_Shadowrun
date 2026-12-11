// Live cutscene and intro content: the scene lists (one word per scene, lists in bank
// 81), the intro's screen and scene lists and the credits streams. The places remain
// phase 4 content references.
import { cutsceneListReference } from './scene-commands.mjs';
import { BYTE_BITS, WORD_MASK } from '../constants/bits.mjs';

const SCENE_LISTS = 0x81f48d,
  LIST_BANK = SCENE_LISTS & ~WORD_MASK;

// The scene's list as a long address in bank 81.
export const cutsceneSceneList = (mem, scene) =>
  cutsceneListReference(mem, scene) ??
  LIST_BANK |
    mem.read8(SCENE_LISTS + scene * 2) |
    (mem.read8(SCENE_LISTS + scene * 2 + 1) << BYTE_BITS);

// The intro's lists: the screen set-up and the scene (NMI callback and more).
export const INTRO_SCREEN_LIST = 0x81f6ef,
  INTRO_SCENE_LIST = 0x81f79f;

// The credits' packed character map and text.
export const CREDITS_CHARACTER_STREAM = 0x85fd38,
  CREDITS_TEXT_STREAM = 0x81f2bd;
