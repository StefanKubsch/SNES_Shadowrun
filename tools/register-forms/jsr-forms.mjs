// The RTS and RTL forms of lifted routines for register-level call tables and caller
// harnesses (moved from src/, whose live callers run the routines without their JSR and
// JSL frames). Each runs the lifted sequence or function, then returns through the
// caller's frame (suffix Jsr for RTS, Jsl for RTL).
import { playSoundEffectCall } from '../../src/system/sound-effects.mjs';
import { startNewGame } from '../../src/game/game-start.mjs';
import { moveAndAnimateInPlace } from '../../src/game/object-motion.mjs';
import { timeLimitSequence } from '../../src/game/time-limit.mjs';
import { drawTextBuffer } from '../../src/game/text-draw.mjs';
import { waitForCounterWord } from '../../src/system/frame-wait.mjs';

function* rts(h) {
  let result;
  yield () => {
    result = h.rts();
  };
  return result;
}

// The sound effect 80:C46E.
export function playSoundEffectJsr(h) {
  playSoundEffectCall(h);
  return h.rts();
}

// A new game 80:960D. Game state only (user decision 2026-11-17): the first room the
// original returns in A is not kept.
export function startNewGameJsr(h) {
  startNewGame(h.a);
  return h.rts();
}

// The motion pass 80:AFC4; nothing in it waits.
export function moveAndAnimateJsr(h) {
  moveAndAnimateInPlace(h);
  return h.rts();
}

// The time limit 80:E270; its notice and text wait for the NMI of their uploads.
export function* timeLimitJsr(h, events, renderBuffer = drawTextBuffer) {
  yield* timeLimitSequence(h, events, renderBuffer);
  return yield* rts(h);
}

// A sequence, then the RTS (or RTL) of its register-level entry.
function* thenReturn(h, sequence, long = false) {
  yield* sequence;
  let result;
  yield () => {
    result = long ? h.rtl() : h.rts();
  };
  return result;
}
// The word wait 81:B0A1 as called with JSL.
export const frameWaitJsl = (h, events) => thenReturn(h, waitForCounterWord(h, events), true);
