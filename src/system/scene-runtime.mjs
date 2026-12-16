// The runtime of a lifted scene (docs/MATRIX-LIFT.md): its memory and the video,
// hardware, sound and random interfaces, built on the native call accessor h of
// the running scene or NMI callback.
import { accessorPort, soundOf } from './hardware-port.mjs';
import { randomBelow } from './random.mjs';

export function sceneRuntime(h) {
  const a = h.a,
    mem = a.mem,
    port = accessorPort(a);
  return {
    h,
    mem,
    wram: mem.wram,
    // The picture back end of the devices (src/video/picture-video.mjs), or null.
    video: a.video,
    port,
    // The sound player (src/audio/sequencer.mjs): the game's named sound requests.
    get audio() {
      return soundOf(port);
    },
    // A random number from 0 to range - 1.
    random: (range) => randomBelow(mem, port, range),
  };
}
