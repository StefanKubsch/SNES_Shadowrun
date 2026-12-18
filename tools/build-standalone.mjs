// Builds the standalone program (standalone/README.md, "Build and run"): packs the game
// files, builds the release with Cargo and gives the program its product name.
// User decision 2026-12-18: the Windows program is "Shadowrun Enhanced.exe". Rust crate
// names cannot hold a space, so Cargo builds shadowrun(.exe) and this step copies it.
// Usage: node tools/build-standalone.mjs
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildPack } from './pack-standalone.mjs';

export const PRODUCT_NAME = 'Shadowrun Enhanced';
const CRATE_NAME = 'shadowrun';

// The program file names on this platform: the one Cargo builds and the product's.
export function programNames(platform = process.platform) {
  const extension = platform === 'win32' ? '.exe' : '';
  return { built: CRATE_NAME + extension, product: PRODUCT_NAME + extension };
}

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(`${command} ${args.join(' ')} failed (${result.status})`);
}

export async function buildStandalone(root) {
  const standalone = join(root, 'standalone'),
    release = join(standalone, 'target', 'release'),
    { built, product } = programNames();
  mkdirSync(join(standalone, 'target'), { recursive: true });
  writeFileSync(join(standalone, 'target', 'game.pak'), (await buildPack(root)).pack);
  run('cargo', ['build', '--release'], standalone);
  copyFileSync(join(release, built), join(release, product));
  return join(release, product);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  console.log(await buildStandalone(root));
}
