import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONTROLS, normalizeControls, parseControls } from '../src/crt/controls.mjs';

const withDefaults = (value) => ({ ...DEFAULT_CONTROLS, ...value });

test('control fields fall back independently and preserve valid zero gain', () => {
  for (const [input, expected] of [
    [{ brightness: 0.04 }, { brightness: 0.04 }],
    [{ contrast: 0 }, { contrast: 0 }],
    [{ brightness: '0.04', contrast: 1.4 }, { contrast: 1.4 }],
    [
      { brightness: -0.1, contrast: 2 },
      { brightness: -0.1, contrast: 2 },
    ],
    [
      { brightness: 0.1, contrast: 0 },
      { brightness: 0.1, contrast: 0 },
    ],
    [{ verticalSize: 1.2 }, { verticalSize: 1.2 }],
    [{ horizontalSize: 0.95 }, { horizontalSize: 0.95 }],
    [
      { verticalSize: 0.5, horizontalSize: 0.1 },
      { verticalSize: 0.9, horizontalSize: 0.9 },
    ],
    [{ verticalSize: 9 }, { verticalSize: 2 }],
    [{ brightness: null, contrast: -Infinity, verticalSize: '1.2', horizontalSize: null }, {}],
  ]) {
    assert.deepEqual(normalizeControls(Object.freeze(input)), withDefaults(expected));
  }
});

test('renderer limits narrow single fields', () => {
  const limits = { verticalSize: [1, 1.35] };
  assert.equal(normalizeControls({ verticalSize: 1.9 }, limits).verticalSize, 1.35);
  assert.equal(normalizeControls({ contrast: 1.9 }, limits).contrast, 1.9);
  assert.equal(normalizeControls({ verticalSize: 1.3 }, { verticalSize: [1, 1] }).verticalSize, 1);
});

test('stored partial controls ignore unrelated keys and nonnumeric JSON values', () => {
  assert.deepEqual(
    parseControls('{"contrast":0,"unknown":7}'),
    withDefaults({ brightness: 0, contrast: 0 }),
  );
  assert.deepEqual(
    parseControls('{"brightness":0.04,"contrast":{},"__proto__":{}}'),
    withDefaults({ brightness: 0.04, contrast: 1 }),
  );
  // Settings stored before the deflection sizes existed take the caller's preset.
  const preset = { ...DEFAULT_CONTROLS, horizontalSize: 0.97, verticalSize: 1.35 };
  assert.deepEqual(parseControls('{"brightness":0.02,"contrast":1.1}', preset), {
    ...preset,
    brightness: 0.02,
    contrast: 1.1,
  });
  assert.deepEqual(parseControls('broken', preset), preset);
  assert.equal(parseControls('{"verticalSize":1.1}', preset).verticalSize, 1.1);
});

test('normalization and storage fallback return independent mutable settings', () => {
  const input = Object.freeze({ brightness: 0.04, contrast: 1.4 });
  const first = normalizeControls(input);
  first.brightness = 0.1;
  assert.deepEqual(normalizeControls(input), withDefaults({ brightness: 0.04, contrast: 1.4 }));
  for (const stored of [null, 'broken']) {
    const settings = parseControls(stored);
    assert.notEqual(settings, DEFAULT_CONTROLS);
    settings.contrast = 0;
    assert.deepEqual(parseControls(stored), {
      brightness: 0,
      contrast: 1,
      horizontalSize: 1,
      verticalSize: 1,
    });
  }
  assert.deepEqual(DEFAULT_CONTROLS, {
    brightness: 0,
    contrast: 1,
    horizontalSize: 1,
    verticalSize: 1,
  });
});
