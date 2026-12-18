// Checks of the standalone host's Rust code (user request 2026-12-18): rustfmt, Clippy
// with warnings as errors (the unit tests included) and the unit tests.
// test:block runs them when a Rust input changed; verify:release runs them when the
// hash of the inputs and the Rust toolchain differs from the last passing run
// (RUST_RECORD), and always with --full. `npm run check:standalone` runs them alone.
// Output stays in the given log folder; only the failing step and its log path return.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, writeFile, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { removeDirQuietly } from './temp-dir.mjs';

const exec = promisify(execFile);
const STANDALONE = 'standalone';
// Repository paths whose change calls for the Rust checks.
export const RUST_INPUT =
  /^standalone\/(?:src\/.+\.rs|build\.rs|Cargo\.(?:toml|lock)|\.cargo\/[^/]+\.toml)$/;
// The hash of the last passing run's inputs (verify:release).
export const RUST_RECORD = '.cache/release/standalone-rust.json';
export const RUST_CHECKS = [
  { name: 'rust-format', args: ['fmt', '--check'] },
  {
    name: 'rust-clippy',
    args: ['clippy', '--release', '--all-targets', '--', '-D', 'warnings'],
  },
  { name: 'rust-test', args: ['test', '--release'] },
];
const OUTPUT_LIMIT = 64 * 1024 * 1024,
  MS_PER_SECOND = 1000;

export const rustChanged = (paths) => paths.some((path) => RUST_INPUT.test(path));

async function listRust(root, dir, out) {
  for (const entry of await readdir(join(root, dir), { withFileTypes: true })) {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) await listRust(root, path, out);
    else if (RUST_INPUT.test(path)) out.push(path);
  }
  return out;
}
// The Rust inputs of the standalone host, sorted.
export async function rustInputs(root) {
  const paths = await listRust(root, `${STANDALONE}/src`, []);
  for (const path of ['build.rs', 'Cargo.toml', 'Cargo.lock'].map((n) => `${STANDALONE}/${n}`))
    if (existsSync(join(root, path))) paths.push(path);
  const cargoDir = `${STANDALONE}/.cargo`;
  if (existsSync(join(root, cargoDir))) await listRust(root, cargoDir, paths);
  return paths.sort();
}
async function cargoVersions(cwd) {
  try {
    const versions = await Promise.all(
      ['rustc', 'cargo'].map((tool) => exec(tool, ['-V'], { cwd, windowsHide: true })),
    );
    return versions.map(({ stdout }) => stdout.trim()).join('\n');
  } catch {
    throw Error('Rust is not installed (rustc or cargo not found); see standalone/README.md');
  }
}
// The hash of every Rust input and the toolchain versions.
export async function rustInputHash(root) {
  const hash = createHash('sha256');
  hash.update(await cargoVersions(join(root, STANDALONE)));
  for (const path of await rustInputs(root)) {
    hash.update(`\0${path}\0`);
    hash.update(await readFile(join(root, path)));
  }
  return hash.digest('hex');
}

// Runs the checks in order; throws at the first failing one with its log path.
export async function checkRust(root, logDir) {
  const cwd = join(root, STANDALONE),
    started = Date.now();
  await cargoVersions(cwd);
  for (const { name, args } of RUST_CHECKS) {
    const logPath = join(logDir, `${name}.log`);
    try {
      const { stdout, stderr } = await exec('cargo', args, {
        cwd,
        windowsHide: true,
        maxBuffer: OUTPUT_LIMIT,
      });
      await writeFile(logPath, stdout + stderr);
    } catch (error) {
      await writeFile(logPath, `${error.stdout ?? ''}${error.stderr ?? ''}\n${error.message}\n`);
      throw Error(`Rust check ${name} (cargo ${args.join(' ')}) failed; log: ${logPath}`, {
        cause: error,
      });
    }
  }
  return { seconds: Math.round((Date.now() - started) / MS_PER_SECOND) };
}

// verify:release: runs the checks unless the inputs match the last passing run.
export async function releaseRustCheck(root, logDir, { full = false } = {}) {
  const hash = await rustInputHash(root),
    recordPath = join(root, RUST_RECORD);
  const recorded = existsSync(recordPath)
    ? JSON.parse(await readFile(recordPath, 'utf8')).hash
    : null;
  if (!full && recorded === hash) return { ran: false };
  const result = await checkRust(root, logDir);
  await mkdir(dirname(recordPath), { recursive: true });
  await writeFile(recordPath, JSON.stringify({ hash }, null, 2) + '\n');
  return { ran: true, ...result };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const logDir = await mkdtemp(join(tmpdir(), 'snes-rust-'));
  try {
    const { seconds } = await checkRust(root, logDir);
    await removeDirQuietly(logDir);
    console.log(`Rust: format, Clippy and tests passed in ${seconds} s.`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
