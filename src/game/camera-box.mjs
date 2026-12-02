// Clamp the projected camera position to the room's two map axes, then project back.
// Named content limits retain live reads; state owns the diagnostic result encoding.
import { cameraState } from '../state/camera.mjs';
import { cameraBoundsContent } from '../content/camera-bounds.mjs';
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
  const bounds = cameraBoundsContent(mem, state.boxAddress),
    shiftedX = (state.projectedX - CAMERA_CENTRE_X) & WORD_MASK,
    doubleY = ((CAMERA_CENTRE_Y - state.projectedY) << 1) & WORD_MASK;
  let a = ((doubleY - shiftedX) & WORD_MASK) >>> AXIS_SHIFT,
    b = ((doubleY + shiftedX) & WORD_MASK) >>> AXIS_SHIFT,
    clamped = null;
  state.doubleY = doubleY;
  state.axisA = a;
  state.axisB = b;
  state.publishClampResult(null);
  if (bounds.minimumA === NO_BOX) return;
  // Below the minimum: the minimum; at or above the maximum: the maximum (unsigned).
  const clamp = (value, minimum, maximum, minimumName, maximumName) => {
    if (value < minimum) {
      value = minimum;
      clamped = minimumName;
    }
    if (value >= maximum) {
      value = maximum;
      clamped = maximumName;
    }
    return value;
  };
  a = clamp(a, bounds.minimumA, bounds.maximumA, 'aMinimum', 'aMaximum');
  b = clamp(b, bounds.minimumB, bounds.maximumB, 'bMinimum', 'bMaximum');
  state.axisA = a;
  state.axisB = b;
  state.publishClampResult(clamped);
  if (!clamped) return;
  state.projectedX = ((((b - a) & WORD_MASK) << X_SHIFT) + CAMERA_CENTRE_X) & WORD_MASK;
  state.projectedY = (CAMERA_CENTRE_Y - (((b + a) & WORD_MASK) << 1)) & WORD_MASK;
}
