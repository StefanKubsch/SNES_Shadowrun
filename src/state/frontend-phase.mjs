// The front end's phase words. The prologue, the title and the cutscenes never run
// together and time-share the original's direct page words 14 to 1F, which in play
// hold scratch slots and object-work arguments. This module is the one place that
// knows where they lie; the state of each phase names its words here. A word that
// straddles two owners (cutscene speed, at the scratch tail and the object-work slot
// change word) resolves per byte, so every alias between the phases is kept.
import { workspaceWord, workspaceByte } from './workspace-words.mjs';

const PROLOGUE = Object.freeze({
    // Prologue scroll: text offset of the next line, frames until the next scroll
    // line, and the scroll position.
    read: 0x18,
    delay: 0x1c,
    scroll: 0x1e,
  }),
  // Title scroll of 81:D694 (NMI 81:D93E pans until position reaches 0401, then
  // 81:DCAC scrolls vertically): position, speed, and the fraction of the position
  // (pan) or the target speed (vertical scroll); upload indexes the table 81:DD8B.
  TITLE = Object.freeze({ upload: 0x18, speedTarget: 0x1a, speed: 0x1c, position: 0x1e }),
  // Cutscenes of 81:CDF8, CF72 and D479: BG1 vertical scroll, BG2 speed with its step
  // and target and fixed-point position, and the scene/mirror word.
  CUTSCENE = Object.freeze({
    scrollY: 0x14,
    speed: 0x16,
    speedStep: 0x18,
    speedTarget: 0x1a,
    position: 0x1c,
    scene: 0x1e,
  });
export const FRONTEND_PHASE_WORDS = Object.freeze({
  prologue: PROLOGUE,
  title: TITLE,
  cutscene: CUTSCENE,
});

// The named words of one phase as property descriptors.
export function frontendPhaseWords(wram, phase) {
  return Object.fromEntries(
    Object.entries(FRONTEND_PHASE_WORDS[phase]).map(([name, at]) => [
      name,
      workspaceWord(wram, at),
    ]),
  );
}
// One byte (0 low, 1 high) of a named phase word as a property descriptor.
export const frontendPhaseByte = (wram, phase, name, byte) =>
  workspaceByte(wram, FRONTEND_PHASE_WORDS[phase][name] + byte);
