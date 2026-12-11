// Load editable motion assets through the same validation used by the browser.
import { readAsset } from './cartridge-harness.mjs';
import { loadCartridge } from '../src/data/cartridge.mjs';

const MOTION_ASSET = 'vm-actions.json';
export const motionAsset = JSON.parse(new TextDecoder().decode(await readAsset(MOTION_ASSET)));
export async function loadMotionEdit(edit) {
  return loadCartridge(async (name) => {
    if (name !== MOTION_ASSET) return readAsset(name);
    const asset = structuredClone(motionAsset);
    edit(asset);
    return new TextEncoder().encode(JSON.stringify(asset));
  });
}
