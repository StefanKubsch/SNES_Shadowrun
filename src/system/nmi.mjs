// NMI control and the scene screen start (lifted from 81:EB7B, 81:EB89, 80:C109
// and 81:EB97; register-level versions in proof/system/main-scene-video.mjs).
// The interrupt mask is game state that the frame wait reads; the platform sets the
// interrupts from it (src/platform/interrupts.mjs). The NMI handler calls the long
// callback in 7E:006E-0070.
import { frameCallback } from '../content/frame-callbacks.mjs';
import {
  AUTO_CONTROLLER_READ,
  FRAME_INTERRUPT,
  frameControlState,
} from '../state/frame-control.mjs';
import { prepareSceneVideo } from '../platform/scene-screen-video.mjs';
import { setInterrupts } from '../platform/interrupts.mjs';
import { turnScreenOff } from '../platform/display.mjs';
import { BYTE_MASK } from '../constants/bits.mjs';

// Original instructions of the interrupt writes, the sites of the device model.
const ENABLE_SITE = 0x81eb84,
  DISABLE_SITE = 0x81eb92,
  JOYPAD_ONLY_SITE = 0x81eb9f;
// The scene start installs the callback 81:EC15 (a plain return); the platform fills
// the colours from 16 on with the clear colour (src/platform/scene-screen-video.mjs).
const SCREEN_START_CALLBACK = 0x81ec15;

function setInterruptMask(wram, port, mask, site) {
  frameControlState(wram).interruptMask = mask;
  setInterrupts(port, mask, site);
}

// Enable the frame interrupt and the automatic controller read (81:EB7B).
export function enableNmiAndJoypad(wram, port) {
  setInterruptMask(
    wram,
    port,
    frameControlState(wram).interruptMask | FRAME_INTERRUPT | AUTO_CONTROLLER_READ,
    ENABLE_SITE,
  );
}
// Disable the frame interrupt, keep the other bits (81:EB89).
export function disableNmi(wram, port) {
  setInterruptMask(
    wram,
    port,
    frameControlState(wram).interruptMask & ~FRAME_INTERRUPT & BYTE_MASK,
    DISABLE_SITE,
  );
}
// The NMI callback, a long address (80:C109), published as its frame job.
export function setNmiCallback(wram, callback) {
  frameControlState(wram).callback = frameCallback(callback);
}
// Start a scene screen (81:EB97): joypad read only, forced blank, the plain callback,
// default registers, empty VRAM, hidden sprites, and CGRAM from colour 16 in the
// clear colour, which is reset to black afterwards.
export function startSceneScreen(wram, video, port) {
  setInterruptMask(wram, port, AUTO_CONTROLLER_READ, JOYPAD_ONLY_SITE);
  turnScreenOff(video);
  disableNmi(wram, port);
  setNmiCallback(wram, SCREEN_START_CALLBACK);
  prepareSceneVideo(video, wram);
  frameControlState(wram).clearedSceneWord = 0;
}
