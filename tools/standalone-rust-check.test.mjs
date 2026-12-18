// Which changes call for the standalone host's Rust checks (standalone-rust-check.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { rustChanged, rustInputs } from './standalone-rust-check.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('Rust sources, manifests and the build script select the Rust checks', () => {
  for (const path of [
    'standalone/src/main.rs',
    'standalone/build.rs',
    'standalone/Cargo.toml',
    'standalone/Cargo.lock',
    'standalone/.cargo/config.toml',
  ])
    assert.ok(rustChanged([path]), path);
  for (const path of [
    'standalone/js/display.mjs',
    'standalone/README.md',
    'standalone/target/release/build/x.rs',
    'src/game/scene-load.mjs',
  ])
    assert.ok(!rustChanged([path]), path);
});

test('the Rust inputs are the sources, manifests and build script of standalone/', async () => {
  const inputs = await rustInputs(root);
  assert.ok(inputs.includes('standalone/src/main.rs'));
  assert.ok(inputs.includes('standalone/Cargo.lock'));
  assert.ok(inputs.every((path) => rustChanged([path])));
  assert.ok(!inputs.some((path) => path.includes('/target/')));
});
