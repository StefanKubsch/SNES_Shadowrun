// Dialog portraits (docs/ROM-FREE.md, step 2). 80:936C (proof/replay/
// native-dialog.mjs) takes the word at 80:94F7 + 2 n for dialog n, a dialog
// record in bank 8D; the long pointer at its start names the portrait record
// ([F6]; also 80:F254 through 1F54 and Jake's dialogs 4E/4F through 7E:3C17).
// A portrait record is 33 bytes: the long pointer of a packed stream that
// 80:9F6D unpacks to 7F:5250 (64 OBJ characters, 4 bpp; 80:8F20 spreads the
// rows of eight, 80:8FF5 sends them to VRAM), then 15 colours that the NMI
// 80:8FBA sends by DMA from [F6] + 3 (0x1E bytes) to CGRAM from colour [$142]
// (91 or A1; proof/replay/main-game-nmi.mjs).
// The table has 139 words: it ends where code begins at 80:960D, no code
// bound is known, and all 139 name distinct dialog records whose portrait
// records are distinct too. The records lie back to back in reverse dialog
// order in five runs (81:FF7F, 84:FF0E, 85:FDB6, 87:FFB4, 89:C1AA to the
// stream 89:CFD8). Records are named by address in the dialog records, so
// each keeps its address (portrait_layout_changed); the streams are in
// assets/vm-lz.json (format obj4).
// Native form assets/vm-portraits.json: per record in address order the
// address, the stream address and the 15 colours as hex words.
import { VmFault } from '../vm/memory.mjs';
import { requireRomAddress } from './rom-bytes.mjs';
import { WORD_MASK, HEX_RADIX, BANK_SIZE, LONG_BYTES } from '../constants/bits.mjs';

export const DIALOG_TABLE = 0x8094f7,
  DIALOGS = 139,
  PORTRAIT_SIZE = 33;
export const PORTRAIT_COLOURS = 15;
const parse = (text, at) => requireRomAddress(text, 'portrait_value_required', at);

// Validated portrait records; only tools write their bytes (tools/image-dialogs.mjs).
export function portraitRecords({ portraits }) {
  const records = [];
  if (portraits?.length !== DIALOGS) throw new VmFault('portrait_layout_changed', DIALOG_TABLE);
  for (const p of portraits) {
    const address = parse(p.address, DIALOG_TABLE),
      stream = parse(p.stream, address);
    if (
      p.colors?.length !== PORTRAIT_COLOURS ||
      p.colors.some((c) => !/^[0-9A-F]{4}$/.test(c ?? ''))
    )
      throw new VmFault('portrait_value_required', address);
    const values = p.colors.map((c) => parseInt(c, HEX_RADIX));
    if ((address & WORD_MASK) + PORTRAIT_SIZE > BANK_SIZE)
      throw new VmFault('portrait_layout_changed', address);
    records.push({
      address: p.address,
      stream: p.stream,
      streamToken: stream,
      colours: { token: address + LONG_BYTES, end: address + PORTRAIT_SIZE, values },
    });
  }
  return records;
}
