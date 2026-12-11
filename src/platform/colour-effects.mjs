// Colour effects on the SNES picture: the fixed colour and colour math (presentation
// layer, docs/READABLE-GAME.md, phase 5 palettes-and-effects).
//
// The fixed colour (COLDATA $2132; Book I, book1_text.pdf PDF 132, 2-27-18) takes a
// 5-bit intensity in bits 0-4 for the components selected by bits 5 (red), 6 (green) and
// 7 (blue); a component not selected keeps its value. Colour math (CGADSUB $2131; PDF
// 131, 2-27-17) selects the layers in bits 0-4 and the backdrop in bit 5, halves the
// result with bit 6 and subtracts instead of adding with bit 7. CGSWSEL $2130 (PDF 130,
// 2-27-16) bit 1 takes the sub screen instead of the fixed colour.
import {
  CGADSUB_BACKDROP,
  CGADSUB_HALF,
  COLDATA_BLUE,
  COLDATA_GREEN,
  COLDATA_RED,
  COLOUR_COMPONENT_MASK,
  LAYER_BG1,
  LAYER_BG2,
  LAYER_BG3,
  LAYER_BG4,
  LAYER_OBJ,
} from '../constants/ppu.mjs';

const ALL_COMPONENTS = COLDATA_RED | COLDATA_GREEN | COLDATA_BLUE,
  CGADSUB_SUBTRACT = 0x80,
  MAP_LAYERS = LAYER_BG1 | LAYER_BG2 | CGADSUB_BACKDROP,
  ALL_LAYERS = LAYER_BG1 | LAYER_BG2 | LAYER_BG3 | LAYER_BG4 | LAYER_OBJ | CGADSUB_BACKDROP,
  // The flash: grey 5 subtracted from the map layers and the backdrop, halved (81:888B).
  FLASH_LEVEL = 5;

/** Levels of a fixed colour component, 0 to 31. */
export const COLOUR_LEVELS = COLOUR_COMPONENT_MASK + 1;

// No colour effect: a black fixed colour and no colour math (81:886A).
export function clearColourEffect(video) {
  video.setFixedColour(ALL_COMPONENTS);
  video.setColourMathLayers(0);
}
// The flash: the map layers and the backdrop darkened by half of a dark grey.
export function showColourFlash(video) {
  video.setFixedColour(FLASH_LEVEL | ALL_COMPONENTS);
  video.setColourMathLayers(CGADSUB_SUBTRACT | CGADSUB_HALF | MAP_LAYERS);
}
// A colour ramp step: grey (fast ramp) or red (slow ramp) at level added to the map
// layers and the backdrop. The red ramp sets red, then green and blue to 0.
export function showColourRamp(video, level, grey) {
  if (grey) video.setFixedColour(level | ALL_COMPONENTS);
  else {
    video.setFixedColour(level | COLDATA_RED);
    video.setFixedColour(COLDATA_GREEN | COLDATA_BLUE);
  }
  video.setColourMathLayers(MAP_LAYERS);
}
// Start a fade to or from white: the fixed colour added to every layer and the
// backdrop.
export function startWhiteFade(video) {
  video.setColourSelect(0);
  video.setColourMathLayers(ALL_LAYERS);
}
// The white fade's level (0 to 31) on all three components.
export function setWhiteLevel(video, level) {
  video.setFixedColour(level | ALL_COMPONENTS);
}
