// Window style and backdrop publication. Source words keep their shared aliases;
// the caller draws game status only after the platform has completed the map.
import { windowScreenState } from './window-screen-state.mjs';
import { showWindowStyle } from './window-styles.mjs';
import { loadWindowMap } from './window-map.mjs';
import { streamReference, streamSource } from '../content/packed-streams.mjs';
import { WORD_BITS } from '../constants/bits.mjs';

export function loadWindowScreenMap(mem, wram) {
  const state = windowScreenState(wram);
  loadWindowMap(
    mem,
    streamSource(mem, state.source | (state.sourceBank << WORD_BITS)),
    state.sourceBank,
  );
}

// A cached style has no effects. On a miss, publish the style before its tiles and
// colours, then publish the map source and unpack it. Failures retain this prefix.
export function showWindowScreenStyle({ mem, wram, video }, style) {
  const state = windowScreenState(wram);
  if (style === state.manager.loadedStyle) return false;
  state.manager.loadedStyle = style;
  state.styleArgument = style;
  const map = showWindowStyle(mem, video, style);
  state.sourceBank = map >>> WORD_BITS;
  state.source = streamReference(mem, map);
  loadWindowScreenMap(mem, wram);
  return true;
}
