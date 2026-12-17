// The game services of a test fixture, built as the product builds them
// (src/script/natives.mjs): device access over the host's memory with the code bank
// as data bank. Lifted code takes them as `{ a }` and keeps no CPU context.
import { DeviceAccess } from '../src/vm/device-access.mjs';
import { CODE_BANK } from '../src/constants/memory-map.mjs';

export function gameServices(host, devices = null) {
  return Object.assign(new DeviceAccess(host), { dataBank: CODE_BANK, devices });
}
