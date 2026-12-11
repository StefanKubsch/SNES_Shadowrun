// Exercise edits at the real validation boundary before cloning worker content.
import { loadFullCartridge } from './full-cartridge.mjs';
import { readAsset } from './cartridge-harness.mjs';
export const editedCartridge = (edits) =>
  loadFullCartridge(async (name) => {
    const bytes = await readAsset(name);
    if (!Object.hasOwn(edits, name)) return bytes;
    const asset = JSON.parse(new TextDecoder().decode(bytes));
    edits[name](asset);
    return new TextEncoder().encode(JSON.stringify(asset));
  });
