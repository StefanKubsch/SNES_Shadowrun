// Matrix white transitions retain their frame waits and video observation points.
import { COLOUR_LEVELS, setWhiteLevel, startWhiteFade } from './colour-effects.mjs';
import { showMatrixLayers, showMatrixScreen } from './matrix-video.mjs';

// Fade to white by colour addition, one level per frame.
export function* fadeMatrixToWhite(m, wait) {
  startWhiteFade(m.video);
  for (let level = 0; level < COLOUR_LEVELS; level++) {
    yield* wait();
    yield () => setWhiteLevel(m.video, level);
  }
}
// Fade back from white and set the matrix layers and colour math.
export function* fadeMatrixFromWhite(m, wait) {
  const { video } = m;
  showMatrixLayers(video);
  for (let level = COLOUR_LEVELS - 1; level >= 0; level--) {
    yield* wait();
    yield () => setWhiteLevel(video, level);
  }
  yield () => showMatrixScreen(video);
}
