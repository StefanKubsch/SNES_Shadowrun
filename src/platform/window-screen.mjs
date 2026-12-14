// Window style and backdrop publication. Source words keep their shared aliases;
// the caller draws game status only after the platform has completed the map.
import { windowScreenState } from './window-screen-state.mjs';
import { showWindowStyle } from './window-styles.mjs';
import { loadWindowMap } from './window-map.mjs';
import { streamReference, streamSource } from '../content/packed-streams.mjs';
import { WORD_BITS, WORD_MASK } from '../constants/bits.mjs';
import { frameRequests } from './frame-requests.mjs';
import { noticeState } from '../state/notices.mjs';
import { sendTextFont, showGameTextLayer } from './game-screen-video.mjs';
import { clearTextTiles } from './frame-uploads.mjs';

const NONE = WORD_MASK,
  EMPTY_LIST = WORD_MASK - 1;
// 81:AB2C: the first window text tile (after the font and the style's tiles) and window
// style.
const WINDOW_FIRST_TILE = 0x27,
  FIRST_WINDOW_STYLE = 0;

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
export function showWindowScreenStyle(m, style) {
  const { mem, wram, video } = m;
  const state = windowScreenState(wram);
  if (style === state.manager.loadedStyle) return false;
  state.manager.loadedStyle = style;
  state.styleArgument = style;
  const map = showWindowStyle(mem, video, style);
  state.sourceBank = map >>> WORD_BITS;
  state.source = streamReference(mem, map);
  loadWindowScreenMap(m.mem, m.wram);
  return true;
}

// The font and its colours by DMA, DMA channels 5-7 for the text transfers, colour
// math on the backdrop and all layers, the text layer shown, no windows, the first
// window style and the window map upload (81:AB2C).
export function setUpGameWindows(m, drawStatus) {
  const { wram, video } = m,
    windows = windowScreenState(wram);
  sendTextFont(video);
  showGameTextLayer(wram);
  for (let index = windows.slots.length - 1; index >= 0; index--) windows.slots[index].active = 0;
  windows.manager.loadedStyle = NONE;
  noticeState(m.mem.wram).resetWindows();
  if (showWindowScreenStyle(m, FIRST_WINDOW_STYLE)) drawStatus(m);
  windows.manager.nextTile = WINDOW_FIRST_TILE;
  const requests = frameRequests(wram);
  requests.tileUpload[0] = 0;
  requests.bufferUpload[0] = 0;
  requests.bufferReadback[0] = 0;
  windows.manager.firstIndex = 0;
  noticeState(m.mem.wram).effectFrames = 0;
  windows.manager.lastIndex = EMPTY_LIST;
  requests.mapUpload[0] = 1;
  clearTextTiles(m.wram, m.video);
}
