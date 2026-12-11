// Frame callbacks (docs/READABLE-GAME.md, step 480): a scene installs the frame job its NMI
// runs. The published callback (direct page 6E to 70) holds the job's index from 1 in the
// original callback's bank, through the shared reference codec; any other long keeps its
// value. The order names the jobs of src/system/live-frame-jobs.mjs.
import { bankedReferenceCodec, encodeReference } from './reference-codec.mjs';

export const FRAME_CALLBACKS = Object.freeze({
  game: 0x80c152,
  matrix: 0x81bec3,
  cutscene: 0x81d479,
  intro: 0x81df0e,
  titleObjects: 0x81dad6,
  prologue: 0x81dd54,
  titlePan: 0x81d93e,
  titleScroll: 0x81dcac,
  startMenu: 0x81e6ae,
  // Boot screens install an empty callback.
  none: 0x81e839,
});
const codec = bankedReferenceCodec(Object.values(FRAME_CALLBACKS));
// The published callback of an original callback address.
export const frameCallback = (long) => encodeReference(codec, long);
