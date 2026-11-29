// Values exposed to scripts retain their original bus access widths.
import { scriptServiceState } from '../state/script-services.mjs';
import { BYTE_MASK, WORD_SIGN } from '../constants/bits.mjs';

// 80:9E59: the buttons held.
export const padHeld = (mem) => scriptServiceState(mem).held;
// 80:9E5F: the buttons newly pressed this frame.
export const padPressed = (mem) => scriptServiceState(mem).pressed;
// 80:CD97, 80:D18A and 80:D186 (D18A after a BRK that returns at once): the player
// figure's object slot (negative: none).
export const playerObject = (mem) => scriptServiceState(mem).player;
// 80:C0F7 and 80:C100: the glove sprite's screen X and Y (bytes).
export const gloveScreenX = (mem) => scriptServiceState(mem).gloveX & BYTE_MASK;
export const gloveScreenY = (mem) => scriptServiceState(mem).gloveY & BYTE_MASK;
// 80:D9A7: the signed word halved (an arithmetic shift right).
export const halveSigned = (value) => (value >>> 1) | (value & WORD_SIGN);
