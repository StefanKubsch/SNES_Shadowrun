// Validate edited room assets through the product loader before worker cloning.
import { readAsset } from './cartridge-harness.mjs';
import { loadFullCartridge } from './full-cartridge.mjs';
import { decodeReference, encodeReference } from '../src/content/reference-codec.mjs';
export const loadRoomEdit = (edit) =>
  loadFullCartridge(async (name) => {
    const bytes = await readAsset(name);
    if (name !== 'vm-rooms.json') return bytes;
    const asset = JSON.parse(new TextDecoder().decode(bytes));
    edit(asset);
    return new TextEncoder().encode(JSON.stringify(asset));
  });
// The published list cursor (bank and list index from 1) of an original list address,
// and back.
export const roomListCursor = (gameContent, address) =>
  encodeReference(gameContent.roomLayout.cursors, address);
export const roomListToken = (gameContent, cursor) =>
  decodeReference(gameContent.roomLayout.cursors, cursor);
