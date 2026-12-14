// Menu title palette preparation and the complete travelling-light/white-fade sequence.
import { tableAt } from '../content/table-value.mjs';
import { paletteColour } from '../content/palette-records.mjs';
import { WORD_BITS, WORD_MASK } from '../constants/bits.mjs';
import { COLOUR_MASK } from '../constants/ppu.mjs';
import { serviceWords } from '../state/service-words.mjs';
import { menuColour, setMenuColour, showMenuTitleLayers } from './start-menu-video.mjs';

const TITLE_BASE_COLOURS = 0x85ebc0,
  TITLE_BASE_LAST = 15,
  TITLE_FADE_FIRST = 16,
  TITLE_FADE_LAST = 63,
  WHITE = COLOUR_MASK,
  TITLE_GRADIENT_FIRST = 8,
  TITLE_GRADIENT_LAST = 15,
  TITLE_GRADIENT_TAIL = 3,
  TITLE_GRADIENT_STEP = 0x863,
  TITLE_FADE_STEPS = 12,
  TITLE_FADE_TAIL_STEP = 6,
  FADE_SOURCE_COLOURS = 0x85ebe0;

// Keep the shared menu cursor word and the private base-colour service bytes.
const TITLE_COLOUR_LAYOUT = { titleColour: 0x0e, titleBaseColour: 0x1e };
const colourWords = serviceWords(TITLE_COLOUR_LAYOUT);
const states = new WeakMap();
export function menuTitleColourState(wram) {
  let state = states.get(wram);
  if (!state) {
    state = Object.defineProperties({}, colourWords(wram));
    states.set(wram, state);
  }
  return state;
}

export function prepareMenuTitleColours(mem) {
  for (let n = TITLE_FADE_LAST; n >= TITLE_FADE_FIRST; n--) setMenuColour(mem, n, WHITE);
  for (let n = TITLE_BASE_LAST; n >= 0; n--)
    setMenuColour(mem, n, paletteColour(mem, TITLE_BASE_COLOURS + n * 2));
}

// One fade step of the title colours 16-63 from white.
export function fadeTitleColours(mem, step) {
  const t = mem.gameContent.frontendTables.menu,
    entry = step >>> 1,
    shift = tableAt(t.fadeShifts, entry),
    mask = tableAt(t.fadeMasks, entry);
  for (let n = TITLE_FADE_LAST; n >= TITLE_FADE_FIRST; n--) {
    // LSR shift times on a 16-bit word.
    const source = FADE_SOURCE_COLOURS + (n - TITLE_FADE_FIRST) * 2,
      colour = shift >= WORD_BITS ? 0 : ((paletteColour(mem, source) ^ WHITE) & mask) >>> shift;
    setMenuColour(mem, n, colour ^ WHITE);
  }
}
export function* animateMenuTitleColours(m, wait) {
  const state = menuTitleColourState(m.mem.wram);
  const { mem } = m,
    gradient = (n, value) => setMenuColour(mem, n, value);
  yield () => {
    const colour = menuColour(mem, TITLE_GRADIENT_FIRST);
    state.titleColour = colour;
    state.titleBaseColour = colour;
  };
  for (let n = TITLE_GRADIENT_LAST; n >= TITLE_GRADIENT_FIRST; n--) {
    yield* wait();
    yield* wait();
    yield () => {
      if (n <= TITLE_GRADIENT_LAST - TITLE_GRADIENT_TAIL)
        gradient(n + TITLE_GRADIENT_TAIL, state.titleBaseColour);
      const colour = (state.titleColour + TITLE_GRADIENT_STEP) & WORD_MASK;
      state.titleColour = colour;
      gradient(n, colour);
    };
  }
  for (let step = 0; step < TITLE_FADE_STEPS; step++) {
    yield* wait();
    yield () => {
      fadeTitleColours(mem, step);
      if (step >= TITLE_FADE_TAIL_STEP)
        // The tail's colours 10, 9 and 8 back to the base, two steps each.
        gradient(
          TITLE_GRADIENT_FIRST + TITLE_GRADIENT_TAIL - 1 - ((step - TITLE_FADE_TAIL_STEP) >>> 1),
          state.titleBaseColour,
        );
      showMenuTitleLayers(m.video, false);
    };
  }
}
