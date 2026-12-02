// Shared frontend input/display state and script-controlled scene motion.
// Intro/title/cutscene objects, fonts, maps, HDMA and random bytes already alias
// independent object/camera/window/scene owners; they must not be copied again.
// The shared script bytes keep their original values without inferred meanings.
import * as W from '../data/wram.mjs';
import { workOwner } from './work-owner.mjs';
const field = (base, count = 1, bytes = 2, stride = bytes) =>
  Object.freeze({ base, count, bytes, stride });
export const FRONTEND_FIELDS = Object.freeze({
  padHeld: field(W.PAD_HELD),
  padPrevious: field(W.PAD_PREVIOUS),
  padPressed: field(W.PAD_PRESSED),
  brightness: field(W.INIDISP_SHADOW),
  mainLayers: field(W.TM_SHADOW),
  subLayers: field(W.TS_SHADOW),
  windowLayers: field(W.TMW_SHADOW),
  hdmaChannels: field(W.HDMAEN_SHADOW),
  fade: field(W.BRIGHTNESS_FADE),
  fadeFrames: field(W.BRIGHTNESS_FADE_FRAMES),
  options: field(W.GAME_OPTIONS),
  randomState: field(W.RANDOM_STATE),
  randomByte: field(W.RANDOM_BYTE, 1, 1),
  scriptedMotion: field(W.MAIN_MENU_WINDOW + 2, (W.PLAYER_IDLE - W.MAIN_MENU_WINDOW - 2) / 2),
  sharedScriptBytes: field(
    W.SCRIPT_GLOVE_CHOICE + 2,
    W.SPELL_CHOICE_HEADER - W.SCRIPT_GLOVE_CHOICE - 2,
    1,
  ),
});
const owner = workOwner(FRONTEND_FIELDS, { resident: true });
export const frontendState = owner.table,
  detachFrontend = owner.detach,
  frontendByte = owner.byte,
  setFrontendByte = owner.setByte;
