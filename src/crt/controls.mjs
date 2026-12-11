// Relative monitor controls, not measured Sony knob positions. See docs/CRT-FILTER.md.
// Brightness is a normalized voltage bias; contrast is relative emitted-light gain.
// horizontalSize and verticalSize multiply the deflection amplitudes (the
// PVM's service H.SIZE and V.SIZE adjustments); 1 is the factory raster.
export const DEFAULT_CONTROLS = Object.freeze({
  brightness: 0,
  contrast: 1,
  horizontalSize: 1,
  verticalSize: 1,
});
// Smallest H.SIZE/V.SIZE control, in units of the reference (50 Hz) factory picture.
export const MIN_DEFLECTION = 0.9;
// Smallest deflection factor a raster receives: the smallest control on the 240-line
// raster of the 50/60 Hz switch, whose factory picture is 288/240 times as tall as the
// 50 Hz one (0.9 * 240 / 288). Render targets and kernel margins are sized for it,
// because the fixed-mm spot and halo are widest in source units there.
export const MIN_RASTER_DEFLECTION = 0.75;
export const CONTROL_LIMITS = Object.freeze({
  brightness: Object.freeze([-0.1, 0.1]),
  contrast: Object.freeze([0, 2]),
  // Generic bounds; the renderer narrows the upper ends to its profile's
  // full-screen fill (geometry.mjs, maxDeflection).
  horizontalSize: Object.freeze([MIN_DEFLECTION, 2]),
  verticalSize: Object.freeze([MIN_DEFLECTION, 2]),
});

// Each field is independent: invalid or missing values use its default;
// finite numbers are clamped without coercing strings or other value types.
// limits may narrow individual fields; defaults may replace the fallbacks.
// Return a fresh settings object so callers cannot mutate defaults or input.
export function normalizeControls(value, limits = {}, defaults = DEFAULT_CONTROLS) {
  const settings = {};
  for (const name of Object.keys(DEFAULT_CONTROLS))
    settings[name] = clampControl(
      value?.[name],
      defaults[name] ?? DEFAULT_CONTROLS[name],
      limits[name] ?? CONTROL_LIMITS[name],
    );
  return settings;
}

function clampControl(value, fallback, limits) {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(limits[1], Math.max(limits[0], value));
}

// Browser storage can be missing, malformed or from an older settings shape.
// Missing fields take the caller's defaults (for example an application preset).
export function parseControls(text, defaults = DEFAULT_CONTROLS) {
  try {
    return normalizeControls(JSON.parse(text), {}, defaults);
  } catch {
    return normalizeControls(null, {}, defaults);
  }
}
