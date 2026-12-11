// The window edge tables that H-DMA channel 0 sends to the window position registers
// WH0 to WH3 (portrait-window.mjs; Book I 2-27, the registers 2126 to 2129): the
// dialog's 16 bytes from 7E:0144 and the member menus' portrait window, 13 bytes from
// 7E:1F3F (copied from 80:E480). The eighth spell name row of the member menu reads on
// into the portrait table, as the original does (member-spells.mjs). The platform owns
// their storage: this owner is registered in the state owner registry
// (src/state/state-owners.mjs), so the byte boundary and the diagnostic projection
// (tools/to-wram.mjs) find the bytes at their original addresses.
import { workOwner } from '../state/work-owner.mjs';

export const DIALOG_WINDOW_EDGES = 0x144,
  PORTRAIT_WINDOW_EDGES = 0x1f3f;
const DIALOG_TABLE_BYTES = 16,
  PORTRAIT_TABLE_BYTES = 13;
const bytes = (count) => Object.freeze({ count, bytes: 1 });
export const WINDOW_EDGE_FIELDS = Object.freeze({
  dialog: bytes(DIALOG_TABLE_BYTES),
  portrait: bytes(PORTRAIT_TABLE_BYTES),
});
const owner = workOwner(
  WINDOW_EDGE_FIELDS,
  Object.freeze({ dialog: DIALOG_WINDOW_EDGES, portrait: PORTRAIT_WINDOW_EDGES }),
);
export const windowEdges = owner.table,
  detachWindowEdges = owner.detach;
// The registry entry (src/state/state-owners.mjs).
export const WINDOW_EDGE_OWNER = Object.freeze({ name: 'windowEdges', ...owner });
