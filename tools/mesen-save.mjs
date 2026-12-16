// Recreates a saved game of SAVES (tools/mesen-plans.mjs) in Mesen2 and stores it under tools/mesen/saves/;
// the only way to regenerate the test fixture apartment.srm.
// node tools/mesen-save.mjs <name>
// The plan runs from frame 3000; then the command "sram" prints the saved game. The printed checksum belongs in
// SAVES[name].sha256.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findMesen } from './mesen.mjs';
import { explore } from './mesen-explore.mjs';
import { SAVES } from './mesen-plans.mjs';

export async function createSave(exe, name) {
  const save = SAVES[name];
  if (!save) throw Error(`Unknown saved game: ${name}`);
  let bytes = null;
  await explore(exe, [...save.plan, ['sram', name]], {
    start: 3000,
    limit: 30000,
    onLine: (line) => {
      if (line.startsWith(`SRAM ${name} `)) bytes = Buffer.from(line.slice(6 + name.length), 'hex');
    },
  });
  if (!bytes || bytes.length !== 0x2000) throw Error(`No saved game ${name} printed`);
  return bytes;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const name = process.argv[2],
    { exe, reason } = findMesen();
  if (!exe || !SAVES[name]) {
    console.log(
      exe
        ? `Usage: node tools/mesen-save.mjs <${Object.keys(SAVES).join('|')}>`
        : `Mesen missing: ${reason}`,
    );
    process.exit(1);
  }
  const bytes = await createSave(exe, name),
    dir = new URL('./mesen/saves/', import.meta.url);
  mkdirSync(dir, { recursive: true });
  writeFileSync(new URL(SAVES[name].file, dir), bytes);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  console.log(
    `${name}: ${SAVES[name].file}, sha256 ${sha256}${sha256 === SAVES[name].sha256 ? ' (as recorded)' : ' (new, record it in SAVES)'}`,
  );
}
