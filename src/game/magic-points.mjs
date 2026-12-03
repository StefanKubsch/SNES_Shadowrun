// Spend the selected member's magic points or show the insufficient-points notice.
import { memberMenuState } from '../state/member-menu.mjs';
import { partyResourcesState } from '../state/party-resources.mjs';
import { workspaceMemory } from '../state/workspace.mjs';
import { windowManagerState } from '../state/windows.mjs';
import { noticeState } from '../state/notices.mjs';
import { showNotice } from './notice-show.mjs';
import { drawTextBuffer } from './text-draw.mjs';
import { WORD_MASK } from '../constants/bits.mjs';

const NOTICE = { left: 0x0b, top: 0x14, columns: 0x13, rows: 3, text: 1, frames: 0x3c },
  PAID = WORD_MASK,
  NOT_PAID = 0;

// 80:8B43, ending with the native's RTS and composing its notice directly.
export function* spendMagicPointsSequence(h, events, renderBuffer = drawTextBuffer) {
  const { mem } = h.a,
    raw = workspaceMemory(mem.wram),
    state = partyResourcesState(mem),
    opening = windowManagerState(mem.wram).opening,
    notice = noticeState(raw);
  let paid = false;
  yield () => {
    const runner = memberMenuState(mem).resources,
      left = runner.magicPoints - state.cost;
    paid = left >= 0;
    if (paid) {
      runner.magicPoints = left;
      state.result = PAID;
      return;
    }
    opening.left = NOTICE.left;
    opening.top = NOTICE.top;
    opening.columns = NOTICE.columns;
    opening.rows = NOTICE.rows;
    opening.attributes = 0;
    notice.textNumber = NOTICE.text;
    notice.frames = NOTICE.frames;
  };
  if (!paid) {
    yield* showNotice(h, events, renderBuffer);
    yield () => (state.result = NOT_PAID);
  }
}
