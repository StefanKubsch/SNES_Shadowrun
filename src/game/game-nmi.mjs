// The game NMI handler 80:C152: the screen blanked, the requested uploads (the map edges and
// src/platform/frame-uploads.mjs), the joypad, the brightness fade step and the screen shadows.
import { frameJobsState } from '../state/frame-jobs.mjs';
import { gameFrameState } from '../state/game-frame.mjs';
import { accessorPort } from '../system/hardware-port.mjs';
import { videoOf } from '../video/picture-video.mjs';
import { sceneRuntime } from '../system/scene-runtime.mjs';
import { uploadMapEdges } from './camera-scroll.mjs';
import { readJoypad } from '../system/joypad.mjs';
import { writePortraitTileChannel } from '../platform/portrait-tiles.mjs';
import * as uploads from '../platform/frame-uploads.mjs';
import { stepGameBrightness, turnScreenOff } from '../platform/display.mjs';
import { WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';

// 81:8949: unless the map upload is held, with open NMI job lists the marked map edges
// and the scroll registers (81:8954, src/game/camera-scroll.mjs).
export function uploadReadyMapEdges(wram, video) {
  const state = frameJobsState(wram);
  if (state.mapHeld || !state.jobs) return;
  uploadMapEdges(wram, video);
}

// 81:B0D1: one step of a brightness fade. A nonzero fade word counts its frames down;
// at zero a negative fade (out) darkens the screen by one level and reloads the frames
// with its magnitude, a positive one (in) brightens it, turns the screen on and reloads
// the frames with the fade. The fade ends (word cleared) at level 0 out or 15 in.
export function stepBrightnessFade(wram) {
  const state = gameFrameState(wram),
    fade = state.fade;
  if (!fade) return;
  const frames = (state.fadeFrames - 1) & WORD_MASK;
  state.fadeFrames = frames;
  if (frames) return;
  const out = Boolean(fade & WORD_SIGN);
  state.fadeFrames = out ? -fade : fade;
  if (!stepGameBrightness(state, out)) state.fade = 0;
}

// Frame jobs return directly; the compatibility entry above owns the original RTL.
export function updateGameFrame(h) {
  const scene = sceneRuntime(h).video,
    wram = h.a.mem.wram,
    port = accessorPort(h.a),
    video = videoOf(port),
    jobs = frameJobsState(wram);
  turnScreenOff(video);
  uploadReadyMapEdges(wram, scene);
  uploads.clearTextTiles(wram, video);
  uploads.uploadScenePalettes(wram, video);
  const cycled = uploads.uploadPaletteCycleStep(h.a.mem, video);
  uploads.uploadObjectPalettes(wram, video);
  uploads.uploadPictureRecords(h.a.mem, video);
  uploads.uploadSprites(wram, video);
  // Correction: the portrait job 80:8FBA starts channel 0 as the portrait code set it up
  // before the NMI, but a palette cycle step in the same NMI has replaced that setup. The
  // original code then starts a 64 KiB transfer (count 0) from the cycle table's bank to
  // CGDATA, through the I/O area 8B:2000-5FFF, and the portrait never reaches VRAM; the
  // port restores the portrait's channel setup first (docs/BUGFIXES.md, "Portrait upload
  // after a palette cycle step").
  if (cycled && !(jobs.portraitRequest & WORD_SIGN)) writePortraitTileChannel(video);
  uploads.uploadPortraitGraphics(wram, video, h.a.mem.gameContent?.dialogContent?.portraits);
  gameFrameState(wram).padHeld = readJoypad(port);
  uploads.uploadGlove(wram, video);
  stepBrightnessFade(wram);
  uploads.sendScreenShadows(wram, video);
}

// 80:D9AD with 81:B0AC (the script native's JSL): start a brightness fade by n steps (n
// positive darkens): the fade word is -n, its frames |n| + 8, both wrapping in 16 bits.
const FADE_FRAMES_BASE = 8;
export function startBrightnessFade(wram, n) {
  const step = -n & WORD_MASK,
    magnitude = step & WORD_SIGN ? -step & WORD_MASK : step;
  gameFrameState(wram).fade = step;
  gameFrameState(wram).fadeFrames = (magnitude + FADE_FRAMES_BASE) & WORD_MASK;
}
