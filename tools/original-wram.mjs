// Original constants of src/data/wram.mjs that only tools use (user decision 2026-11-27:
// src keeps no original addresses it does not need). Re-exports the src module.
export * from '../src/data/wram.mjs';
import { BUTTON, DIRECTION_BUTTONS } from '../src/constants/buttons.mjs';
export { PROGRAMS_SHADOW, WINDOW_LAYERS_SHADOW } from '../src/platform/screen-shadows.mjs';
export { PORTRAIT_WINDOW_EDGES } from '../src/platform/window-edges.mjs';
export const DP_SELECTION_POINTER = 0xa2;
export const NMI_SAVED_A = 0x1c78;
export const NMI_SAVED_STACK = 0x1c7a;
export const SCENE_BRIGHTNESS = 0x11a3;
export const GLOVE_SCREEN_X = 0x01d5; // OAM byte of the glove sprite (game NMI)
export const GLOVE_SCREEN_Y = 0x01d7;
export const CAMERA_BOX_BANK = 0x0cdc;
export const SHAPE_GRID_ROW_BYTES = 0x80;
export const DP_SCENE_RECORD = 0x0e;
export const DP_SCENE_COUNT = 0x17;
export const RECORD_PROPERTY = 3;
export const MUSIC = 0x1cde; // current music mode (81:EF47)
export const SOUND_LOADED_SET = 0x1ce0; // full sound word cached by 80:C46E before F130
export const APU_COMMAND_TOKEN = 0x1ce4; // F007 command/acknowledgement token
export const APU_PAIR_PENDING = 0x1ce6; // F03A: zero buffers the first byte, nonzero sends the pair
export const APU_PAIR_FIRST_BYTE = 0x1ce7;
export const JAKE_MAGIC = 0x3bfc; // byte 1
export const TEXT_SOURCE_POINTER = 0xcf;
export const TEXT_SOURCE_BANK_WORD = 0xd0;
export const TEXT_SOURCE_BANK = 0xd1;
export const AUDIO_DIRECTORY_POINTER = 0x8c;
export const AUDIO_RAW_SOURCE_POINTER = 0x8f;
export const DP_LIST_TOKENS = 8;
export const DP_LIST_TOKEN_BANK = 0x0a;
export const DP_LIST_VALUES = 0x0c;
export const DP_CURSOR_ROW = 4;
export const STATUS_WINDOW = 0x1f4c; // attributes and equipment (E9C5)
export const STATUS_SUBMENU_WINDOW = 0x1f50; // items, skills, notes or spells
export const SPELL_MENU_SCRIPTS = 0x1e2d; // 80:E810 script appended for another object
export const SPELL_MENU_LEVELS = 0x1e3d;
export const SPELL_MENU_LEADER_SCRIPTS = 0x1e4d; // 80:E81C script kept for the leader
export const SPELL_MENU_LEVEL_POINTERS = 0x1e5d; // record byte of the spell level
export const JAKE_SKILLSOFT = 0x3c05;
export const SETTINGS_CONTROL = 0x701ffd;
export const NOTICE_WINDOW_LAST = 6;
export const ACTION_MENU_OVERRIDE = 0x1fa6;

// Presentation layout constants retired from product code (phase 5).
export const SCENE_BRIGHTNESS_TARGET = 0x11a2;
export const SHAPE_GRID_HIDDEN_ROWS = 8;
export const DP_PICTURE_UPLOAD_INDEX = 0x82;
export const PALETTE_UPLOAD_LIST = 0x17d6;
export const FRONTEND_RANDOM = 0x7f0000;

// Fixed-colour state now belongs to the platform palette owner.
export const COLOUR_REQUEST = 0x1fdc;
export const COLOUR_PHASE = 0x1fde;

// Pad button bits by their original names, for tests that drive the pad words (phase 6:
// product code names them in src/constants/buttons.mjs).
export const PAD_B = BUTTON.b,
  PAD_Y = BUTTON.y,
  PAD_SELECT = BUTTON.select,
  PAD_START = BUTTON.start,
  PAD_DIRECTIONS = DIRECTION_BUTTONS,
  PAD_UP = BUTTON.up,
  PAD_DOWN = BUTTON.down,
  PAD_A = BUTTON.a,
  PAD_X = BUTTON.x,
  PAD_L = BUTTON.l,
  PAD_R = BUTTON.r;
