import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TEST_WATCHDOG_ARGS } from './test-watchdog.mjs';
import { removeDirQuietly } from './temp-dir.mjs';

test('the watchdog ends a test file whose main thread loops synchronously', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'snes-watchdog-'));
  try {
    const hang = join(dir, 'hang.test.mjs'),
      fine = join(dir, 'fine.test.mjs');
    await writeFile(hang, "import test from 'node:test';\ntest('hang', () => { for (;;); });\n");
    await writeFile(fine, "import test from 'node:test';\ntest('fine', () => {});\n");
    const env = { ...process.env, SNES_TEST_STALL_SECONDS: '2' };
    delete env.NODE_TEST_CONTEXT;
    const child = spawn(
      process.execPath,
      [...TEST_WATCHDOG_ARGS, '--test', '--test-reporter=tap', hang, fine],
      { env, windowsHide: true },
    );
    let output = '';
    child.stdout.on('data', (data) => (output += data));
    child.stderr.on('data', (data) => (output += data));
    const code = await new Promise((done) => child.on('close', done));
    assert.notEqual(code, 0);
    assert.match(output, /test watchdog: .*hang\.test\.mjs blocked its main thread/);
    assert.match(output, /^# pass 1$/m);
    assert.match(output, /^# fail 1$/m);
  } finally {
    await removeDirQuietly(dir);
  }
});
