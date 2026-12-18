// Builds the standalone program (standalone/README.md, "Build and run"): packs the game
// files, builds the release with Cargo and gives the program its product name.
// User decision 2026-12-18: the Windows program is "Shadowrun Enhanced.exe". Rust crate
// names cannot hold a space, so Cargo builds shadowrun(.exe) and this step copies it.
// With --archive it also writes the download archive into the release folder
// (src/browser/downloads.mjs): the program alone in a ZIP file, and beside it the
// archive's SHA-256 checksum (user request 2026-12-18) in the form sha256sum -c reads.
// Usage: node tools/build-standalone.mjs [--archive]
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';
import { buildPack } from './pack-standalone.mjs';
import { RELEASE_FOLDER, windowsArchive } from '../src/browser/downloads.mjs';

export const PRODUCT_NAME = 'Shadowrun Enhanced';
const CRATE_NAME = 'shadowrun';

// The program file names on this platform: the one Cargo builds and the product's.
export function programNames(platform = process.platform) {
  const extension = platform === 'win32' ? '.exe' : '';
  return { built: CRATE_NAME + extension, product: PRODUCT_NAME + extension };
}

// ZIP fields (PKWARE APPNOTE 4.3/4.4): signatures, version 2.0, UTF-8 names (flag bit 11),
// deflate, made by Unix (host 3) so that the mode bits keep the program executable there.
const ZIP = Object.freeze({
  local: 0x04034b50,
  central: 0x02014b50,
  end: 0x06054b50,
  version: 20,
  utf8: 0x0800,
  deflate: 8,
  madeBy: (3 << 8) | 20,
  executable: 0o100755 * 0x10000,
});
const LOCAL_BYTES = 30,
  CENTRAL_BYTES = 46,
  END_BYTES = 22,
  DOS_YEAR_BASE = 1980;

// One file as a ZIP archive, stamped with the given time (two-second DOS precision).
export function zipFile(name, bytes, time = new Date()) {
  const path = Buffer.from(name, 'utf8'),
    data = deflateRawSync(bytes, { level: 9 }),
    crc = crc32(bytes),
    dosTime = (time.getHours() << 11) | (time.getMinutes() << 5) | (time.getSeconds() >> 1),
    dosDate =
      ((time.getFullYear() - DOS_YEAR_BASE) << 9) | ((time.getMonth() + 1) << 5) | time.getDate();
  const local = Buffer.alloc(LOCAL_BYTES),
    central = Buffer.alloc(CENTRAL_BYTES),
    end = Buffer.alloc(END_BYTES);
  local.writeUInt32LE(ZIP.local, 0);
  local.writeUInt16LE(ZIP.version, 4);
  local.writeUInt16LE(ZIP.utf8, 6);
  local.writeUInt16LE(ZIP.deflate, 8);
  local.writeUInt16LE(dosTime, 10);
  local.writeUInt16LE(dosDate, 12);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(bytes.length, 22);
  local.writeUInt16LE(path.length, 26);
  central.writeUInt32LE(ZIP.central, 0);
  central.writeUInt16LE(ZIP.madeBy, 4);
  local.copy(central, 6, 4, 28);
  central.writeUInt32LE(ZIP.executable >>> 0, 38);
  central.writeUInt32LE(0, 42);
  const centralAt = LOCAL_BYTES + path.length + data.length;
  end.writeUInt32LE(ZIP.end, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(CENTRAL_BYTES + path.length, 12);
  end.writeUInt32LE(centralAt, 16);
  return Buffer.concat([local, path, data, central, path, end]);
}

// The checksum line of a file: lowercase hex, two spaces, the file name.
export const checksumLine = (bytes, name) =>
  `${createHash('sha256').update(bytes).digest('hex')}  ${name}\n`;
// Writes file.sha256 beside a file.
export const writeChecksum = (file) =>
  writeFileSync(`${file}.sha256`, checksumLine(readFileSync(file), basename(file)));

function run(command, args, cwd, env) {
  const result = spawnSync(command, args, { cwd, env, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(`${command} ${args.join(' ')} failed (${result.status})`);
}

export async function buildStandalone(root, { archive = false } = {}) {
  const standalone = join(root, 'standalone'),
    target = resolve(standalone, process.env.CARGO_TARGET_DIR || 'target'),
    release = join(target, 'release'),
    pack = join(target, 'game.pak'),
    { built, product } = programNames();
  mkdirSync(target, { recursive: true });
  writeFileSync(pack, (await buildPack(root)).pack);
  run('cargo', ['build', '--release'], standalone, {
    ...process.env,
    CARGO_TARGET_DIR: target,
    SHADOWRUN_PACK: process.env.SHADOWRUN_PACK || pack,
  });
  const executable = join(release, product);
  copyFileSync(join(release, built), executable);
  if (!archive) return executable;
  if (process.platform !== 'win32')
    throw new Error(`No download is defined for ${process.platform}`);
  const reported = execFileSync(executable, ['--version'], { encoding: 'utf8' }).trim(),
    version = reported.slice(PRODUCT_NAME.length + 1);
  if (reported !== `${PRODUCT_NAME} ${version}` || !/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(version))
    throw new Error(`Unexpected standalone version: ${reported}`);
  const out = join(root, RELEASE_FOLDER, windowsArchive(version));
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, zipFile(product, readFileSync(executable)));
  writeChecksum(out);
  writeFileSync(
    join(root, 'src/browser/standalone-release.mjs'),
    `// Updated by npm run release:standalone after writing the Windows archive and checksum.\nexport const STANDALONE_VERSION = '${version}';\n`,
  );
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  console.log(await buildStandalone(root, { archive: process.argv.includes('--archive') }));
}
