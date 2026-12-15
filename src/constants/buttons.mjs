// Controller buttons by their physical names (phase 6, docs/READABLE-GAME.md; user
// decision 2026-12-15). The game's held and pressed button sets are made of these bits;
// the platform's input layer builds them. Meanings such as confirm stay with each screen.
export const BUTTON = Object.freeze({
  b: 0x8000,
  y: 0x4000,
  select: 0x2000,
  start: 0x1000,
  up: 0x0800,
  down: 0x0400,
  left: 0x0200,
  right: 0x0100,
  a: 0x0080,
  x: 0x0040,
  l: 0x0020,
  r: 0x0010,
});
// All twelve buttons, the four directions, and every other button (the scripts' "any
// button" test).
export const CONTROLLER_BUTTONS = Object.values(BUTTON).reduce((all, bit) => all | bit),
  DIRECTION_BUTTONS = BUTTON.up | BUTTON.down | BUTTON.left | BUTTON.right,
  ACTION_BUTTONS = CONTROLLER_BUTTONS & ~DIRECTION_BUTTONS;
// The held directions as a number from 0 to 15: up, down, left and right from bit 3 to 0.
export const directionIndex = (held) => (held & DIRECTION_BUTTONS) >>> 8; // magic-number-ok: the high byte
