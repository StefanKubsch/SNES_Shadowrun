# Frame description

The picture is drawn from a frame description, not from PPU registers (state model
rebuild, user decision 2026-11-20; [STATE-MODEL-REBUILD.md](STATE-MODEL-REBUILD.md)).
Game code states what the screen shows in neutral terms; the platform layer keeps the
original's picture state and builds the description; one renderer draws it
([READABLE-GAME.md](READABLE-GAME.md), phase 5). The step-by-step conversion of
November 2026 is in the Git history of this file.

## Path of a picture

1. **Game code** (`src/game`, `src/frontend`, `src/matrix`, `src/cutscene`, `src/intro`,
   `src/system`) asks for tile layers, sprites, palettes, windows, fades and colour
   effects and for decoded pictures, texts and maps to be shown.
2. **Platform layer** (`src/platform/`, [picture-video.mjs](../src/video/picture-video.mjs)):
   typed picture state with the original's character and map memory, palette, sprite
   list, window and colour math settings and per-row H-DMA changes. Register commands
   and per-line H-DMA stay presentation protocols here; source semantics follow
   Book I chapter 27 (PDF 115 to 134) and chapter 28 (PDF 143 to 152).
3. **Frame description:** `describe()` returns either `BLANK_FRAME` (forced blank or
   brightness 0) or brightness, main and sub screen layers, window areas and edges,
   clip and colour math, a 256-colour palette, character and map memory, BG layers,
   sprites with decoded attributes and per-row changes. The exact format is the header
   of [frame-renderer.mjs](../src/video/frame-renderer.mjs).
4. **Renderer:** `renderFrame(description)` draws 256 x 224 RGBA pixels and imports no
   PPU registers or PPU model. The browser hands the pixels to the CRT filter
   ([CRT-FILTER.md](CRT-FILTER.md)).

## Verification

- The golden traces bind the rendered picture of every frame and the video memory
  hash ([STATE-MODEL-REBUILD.md](STATE-MODEL-REBUILD.md)).
- [frame-description.test.mjs](../tools/frame-description.test.mjs) pins the format and
  the renderer's import list; the PPU room, window, H-DMA, large BG and OBJ time-over
  tests cover the composition ([PPU-ROOM.md](PPU-ROOM.md)).

## Limits

- The description covers what the game uses: mode 1 with its windows, colour math and
  H-DMA row changes. Other video modes, mosaic, interlace, direct colour and two-window
  logic are rejected.
- Character and map memory are bytes in the picture state; the text code reads its
  rendered rows back from them, as the original reads video memory.
- The picture state does not prove that every value a frame reads was written; its
  memories start at zero.
