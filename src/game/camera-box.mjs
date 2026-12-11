// Clamp the projected camera position to the room's two map axes, then project back.
// Named content limits retain live reads; state owns the diagnostic result encoding.
import { cameraState } from '../state/camera.mjs';
import { cameraBoundsContent, exceptionalCameraLimit } from '../content/camera-bounds.mjs';
import { WORD_MASK } from '../constants/bits.mjs';
const NO_BOX = WORD_MASK,
  CAMERA_CENTRE_X = 0x400,
  CAMERA_CENTRE_Y = 0x940,
  AXIS_SHIFT = 3,
  X_SHIFT = 2;

export function clampToCameraBox(mem, wram) {
  const state = cameraState(wram);
  if (!state.boxSourceHigh) return;
  state.copyBoxSource();
  const address = state.boxAddress,
    bounds = cameraBoundsContent(mem, address),
    shiftedX = (state.projectedX - CAMERA_CENTRE_X) & WORD_MASK,
    doubleY = ((CAMERA_CENTRE_Y - state.projectedY) << 1) & WORD_MASK;
  let a = ((doubleY - shiftedX) & WORD_MASK) >>> AXIS_SHIFT,
    b = ((doubleY + shiftedX) & WORD_MASK) >>> AXIS_SHIFT;
  state.doubleY = doubleY;
  state.axisA = a;
  state.axisB = b;
  state.publishClampResult(null);
  // Exceptional sources read each limit live, the no-box minimum twice.
  let minimum = bounds ? bounds.minimumA : exceptionalCameraLimit(mem, address, 'minimumA');
  if (minimum === NO_BOX) return;
  // Below the minimum: the minimum; then at or above the maximum: the maximum
  // (unsigned). Both limits of an axis are read before that axis is clamped.
  if (!bounds) minimum = exceptionalCameraLimit(mem, address, 'minimumA');
  let maximum = bounds ? bounds.maximumA : exceptionalCameraLimit(mem, address, 'maximumA'),
    clamped = a >= maximum || minimum >= maximum ? 'aMaximum' : a < minimum ? 'aMinimum' : null;
  a = a < minimum ? minimum : a;
  a = a >= maximum ? maximum : a;
  minimum = bounds ? bounds.minimumB : exceptionalCameraLimit(mem, address, 'minimumB');
  maximum = bounds ? bounds.maximumB : exceptionalCameraLimit(mem, address, 'maximumB');
  if (b >= maximum || minimum >= maximum) clamped = 'bMaximum';
  else if (b < minimum) clamped = 'bMinimum';
  b = b < minimum ? minimum : b;
  b = b >= maximum ? maximum : b;
  state.axisA = a;
  state.axisB = b;
  state.publishClampResult(clamped);
  if (!clamped) return;
  state.projectedX = ((((b - a) & WORD_MASK) << X_SHIFT) + CAMERA_CENTRE_X) & WORD_MASK;
  state.projectedY = (CAMERA_CENTRE_Y - (((b + a) & WORD_MASK) << 1)) & WORD_MASK;
}
