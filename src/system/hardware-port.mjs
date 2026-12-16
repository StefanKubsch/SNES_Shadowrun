// Hardware interface for lifted game code (docs/STRATEGY.md, "Lifted code"): reads
// and writes of the system registers (joypad, counters) at bank-0 addresses. The SNES
// back end passes each access on to the device model. The sound player
// (src/audio/sequencer.mjs) takes the game's sound requests directly.
//
// site is the address of the original instruction. The device model of the live
// game (src/platform/devices.mjs) tells some reads apart by it: the joypad latch,
// the beam counter bytes of the random draw. Another platform ignores it and
// answers by register.
import { VmFault } from '../vm/memory.mjs';

export class HardwarePort {
  // read(address, width, site) and write(address, value, width, site) reach the
  // devices at a bank-0 bus address.
  // video: the register-free picture back end of live play (src/video/picture-video.mjs)
  // or null; videoOf (src/video/picture-video.mjs) hands it to the lifted code.
  // sound: the sound player or null; soundOf hands it to the lifted code.
  constructor(read, write, video = null, sound = null) {
    this.read = read;
    this.write = write;
    this.video = video;
    this.sound = sound;
  }
}
// The sound player of a port.
export function soundOf(port) {
  if (!port.sound) throw new VmFault('sound_player_required');
  return port.sound;
}
// The hardware port of an accessor (src/vm/device-access.mjs).
export const accessorPort = (a) =>
  new HardwarePort(
    (address, width, site) => a.busRead(address, width, site, true),
    (address, value, width, site) => a.busWrite(address, value, width, site, true),
    a.video ?? null,
    a.sound ?? null,
  );
