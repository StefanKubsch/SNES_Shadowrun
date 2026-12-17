// Game files for the standalone host (standalone/README.md, "Packaging"): the files the
// production web edition ships from src/ and assets/ (tools/build-web.mjs) plus the
// host's own scripts in standalone/js/, each compressed with raw deflate into one
// archive that the release build embeds (standalone/build.rs, src/pack.rs).
//
// Format (little endian): the magic "SRPACK1\0", the entry count (u32), then per entry
// the path length (u16), the UTF-8 path relative to the repository with '/'
// separators, the data offset from the start of the data block (u32), the
// compressed and the original size (u32 each); then the data block.
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve, sep } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { isServedPath } from './serve-browser.mjs';
import { PREVIEW_ONLY, SOURCES, editionSource, files } from './build-web.mjs';

export const PACK_MAGIC = 'SRPACK1\0';
const LFS_POINTER = 'version https://git-lfs.github.com/spec/';
const SCRIPTS = 'standalone/js';
const SCRIPT_FILE = /\.(mjs|js)$/;
const DEFLATE_LEVEL = 9;
const MAX_PATH_BYTES = 0xffff;
// Index field sizes: the entry count (u32), a path length (u16), and offset,
// compressed size and original size (three u32).
const COUNT_BYTES = 4,
  PATH_LENGTH_BYTES = 2,
  ENTRY_FIELD_BYTES = 12;
const MIB = 1024 * 1024;

// The repository-relative paths and source files of the packed game files.
export async function packedFiles(root) {
  const chosen = [];
  for (const source of SOURCES.filter((source) => source !== 'index.html'))
    for await (const file of files(resolve(root, source))) {
      const path = '/' + relative(root, file).split(sep).join('/');
      if (!isServedPath(path) || PREVIEW_ONLY.test(path) || path.endsWith('.gz')) continue;
      chosen.push({ path: path.slice(1), file: editionSource(file, path, true) });
    }
  for (const name of (await readdir(resolve(root, SCRIPTS))).sort())
    if (SCRIPT_FILE.test(name))
      chosen.push({ path: `${SCRIPTS}/${name}`, file: resolve(root, SCRIPTS, name) });
  return chosen.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

export async function buildPack(root) {
  const entries = [];
  for (const { path, file } of await packedFiles(root)) {
    const bytes = await readFile(file);
    if (bytes.subarray(0, LFS_POINTER.length).toString('latin1') === LFS_POINTER)
      throw new Error(`${path} is a Git LFS pointer; run git lfs pull before packing`);
    entries.push({
      name: Buffer.from(path, 'utf8'),
      data: deflateRawSync(bytes, { level: DEFLATE_LEVEL }),
      size: bytes.length,
    });
  }
  let indexSize = PACK_MAGIC.length + COUNT_BYTES;
  for (const { name } of entries) {
    if (name.length > MAX_PATH_BYTES) throw new Error(`Path too long: ${name}`);
    indexSize += PATH_LENGTH_BYTES + name.length + ENTRY_FIELD_BYTES;
  }
  const dataSize = entries.reduce((sum, { data }) => sum + data.length, 0),
    pack = Buffer.alloc(indexSize + dataSize);
  let at = pack.write(PACK_MAGIC, 0, 'latin1');
  at = pack.writeUInt32LE(entries.length, at);
  let offset = 0;
  for (const { name, data, size } of entries) {
    at = pack.writeUInt16LE(name.length, at);
    at += name.copy(pack, at);
    at = pack.writeUInt32LE(offset, at);
    at = pack.writeUInt32LE(data.length, at);
    at = pack.writeUInt32LE(size, at);
    offset += data.length;
  }
  for (const { data } of entries) at += data.copy(pack, at);
  return {
    pack,
    files: entries.length,
    size: entries.reduce((sum, { size }) => sum + size, 0),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const root = process.cwd(),
    out = resolve(root, process.argv[2] ?? 'standalone/target/game.pak');
  const { pack, files: count, size } = await buildPack(root);
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, pack);
  const mib = (bytes) => (bytes / MIB).toFixed(1);
  console.log(
    `${relative(root, out).split(sep).join('/')}: ${count} files, ${mib(size)} MiB packed into ${mib(pack.length)} MiB.`,
  );
}
