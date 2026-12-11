# Skip intro

User decision, 2026-12-01: an option in the browser menu's Game overlay lets
Start Game lead straight to the game's start menu. It is a quality-of-life departure
from the original, off by default and off for recordings and tool callers
without the key.

## Original behaviour

After the reset the start-up 80:A133 shows the two boot screens 81:E7BC
([boot-screens.mjs](../src/frontend/boot-screens.mjs)): the logo from scene
list 8A:8000 for 150 frames, with the sound driver started while it is shown,
and the copyright screen from 89:EC26 for 180 frames, each faded in and out.
Between them the settings word is checked and restored; the output mode is
sent last. The owner 80:A139 then runs the title cycle with the title first
([title-cycle.mjs](../src/frontend/title-cycle.mjs)): prologue, skyline and
title, then the start menu. In the live port the menu first waits for input
at about frame 3270.

## Port behaviour with the option

The gameplay key `skipIntro` (src/game/bugfixes.mjs) changes two places:

- The boot screens keep their state work (sound driver start, settings check
  and restore, output mode) and leave out both pictures, holds and fades.
- The game loop ([game-loop.mjs](../src/script/game-loop.mjs)) starts the
  first title cycle like the one after a game: title sound directory, title
  song and the start menu without prologue and title. The start menu builds
  its own screen, so nothing depends on the skipped pictures.

The menu then waits for input at about frame 107; most of that time is the
sound driver upload and the menu song cue. A menu timeout plays the title and
the attract game in turn, as after a game.

The key belongs to the session and its recording like the other gameplay
options: the button is locked while a game runs, and a replay of a recording
with the key repeats the shortened start.

## Tests

- [intro-skip.test.mjs](../tools/intro-skip.test.mjs): key defaults and
  validation, the start menu waiting before frame 200, and Start beginning a
  new game.
- [gameplay-options-browser.test.mjs](../tools/gameplay-options-browser.test.mjs):
  the button persists, locks with the running session and is recorded.
