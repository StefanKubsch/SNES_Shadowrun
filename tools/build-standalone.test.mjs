import test from 'node:test';
import assert from 'node:assert/strict';
import { PRODUCT_NAME, programNames } from './build-standalone.mjs';

test('the standalone program takes its product name on every platform', () => {
  assert.equal(PRODUCT_NAME, 'Shadowrun Enhanced');
  assert.deepEqual(programNames('win32'), {
    built: 'shadowrun.exe',
    product: 'Shadowrun Enhanced.exe',
  });
  assert.deepEqual(programNames('linux'), {
    built: 'shadowrun',
    product: 'Shadowrun Enhanced',
  });
});
