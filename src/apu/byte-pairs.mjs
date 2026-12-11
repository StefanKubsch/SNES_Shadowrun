// Paired sample bytes share the command acknowledgement token (81:F03A).
import { soundState } from '../state/sound.mjs';
import { APUIO0, APUIO1, APUIO2 } from '../constants/hardware-registers.mjs';
import { BYTE_MASK } from '../constants/bits.mjs';
const ECHO_SITE = 0x81f046,
  FIRST_SITE = 0x81f050,
  SECOND_SITE = 0x81f054,
  TOKEN_SITE = 0x81f058;

export function sendSampleByte(wram, port, value) {
  const state = soundState(wram);
  if (state.pairPending === 0) {
    state.pairFirstByte = value;
    state.pairPending = BYTE_MASK;
    return value;
  }
  state.pairPending = 0;
  const token = state.commandToken;
  while (port.read(APUIO0, 1, ECHO_SITE) !== token);
  const next = (token + 1) & BYTE_MASK;
  port.write(APUIO1, state.pairFirstByte, 1, FIRST_SITE);
  port.write(APUIO2, value, 1, SECOND_SITE);
  port.write(APUIO0, next, 1, TOKEN_SITE);
  state.commandToken = next;
  return next;
}
