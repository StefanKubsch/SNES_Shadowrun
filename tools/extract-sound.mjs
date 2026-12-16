// Sound content as JSON plus one WAV per sample (docs/ROM-FREE.md, step 2):
// assets/vm-sound.json and assets/vm-samples/ (src/platform/audio/sound-layout.mjs,
// src/platform/audio/brr.mjs). tools/build-cartridge.mjs checks the way back through
// the product's loader.
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { inspectRom, cpuToOffset } from './rom.mjs';
import { readSound, soundAsset } from './read-sound.mjs';
import { writeWav } from './wav-write.mjs';
import { soundCatalog } from './sound-catalog.mjs';
import { label } from '../src/data/rom-bytes.mjs';

const ROM_SHA256 = '91dbfecf9017264b01885e065cf015840223b8e8d2f95dfa62c4c0d654c2f690';
const { bytes, metadata } = inspectRom(await readFile(process.argv[2] ?? 'Shadowrun (E).smc'));
if (metadata.rom_sha256 !== ROM_SHA256)
  throw new Error('ROM differs from the researched European revision');
const catalog = readSound((cpu) => bytes[cpuToOffset(cpu, bytes.length)]),
  sound = soundAsset(catalog);
// Cross-check with the tool catalog that the data path test pins (tools/sound-catalog.mjs).
const chunks = soundCatalog(bytes)
  .flatMap((d) => [d.base, ...d.items])
  .flatMap((l) => l.chunks.filter((c) => c.kind === 'raw'));
const labels = new Set(catalog.data.map((d) => label(d.address)));
if (!chunks.every((c) => labels.has(label(c.source))))
  throw new Error('a catalog chunk is missing');
const scope =
  'Sound content that 81:F092 and F130 send to the sound driver, as records named by index. samples: one record per sample with its WAV in vm-samples/ (16-bit mono, decoded from silence, nominal 32 kHz), its BRR block headers as hex (blocks) and, for blocks whose PCM does not determine the nibbles, those nibbles (nibbles, by block index). sets: the game set (0) and the title set (3), each with its loaded samples, the slots (in blocks) that sample sets fill, the instruments (a sample or a slot, loop start in blocks), the echo setting, the sounds (instrument, vibrato from 1, note table index or null), vibratos, note tables, the song table (base song index or the loaded bank), the base songs, the stray sounds (a sound the game requests beyond the table of its set, as the fields of the bytes the driver reads there; it plays no sample), the items its music modes load (song banks and sample sets), and the mode list. Song pieces name each other by index; { base: n } names piece n of the base songs. rom: where the original directories, block lists and data lie (tools only). See src/platform/audio/sound-layout.mjs and tools/read-sound.mjs.';
// Arrays of plain values (events, words) stay on one line.
const compact = (text) =>
  text.replace(/\[\n(?:\s*(?:"[^"\n]*"|-?\d+|null),?\n)+\s*\]/g, (m) =>
    JSON.stringify(JSON.parse(m)),
  );
await writeFile(
  'assets/vm-sound.json',
  compact(
    JSON.stringify(
      { format: 'shadowrun-sound-v7', scope, source_rom_sha256: ROM_SHA256, ...sound },
      null,
      1,
    ),
  ) + '\n',
);
// Replace the sample folder completely, so a removed sample leaves no file.
await mkdir('assets/vm-samples', { recursive: true });
for (const name of await readdir('assets/vm-samples'))
  if (name.endsWith('.wav')) await rm(`assets/vm-samples/${name}`);
for (const [file, pcm] of Object.entries(catalog.samples))
  await writeFile(`assets/${file}`, writeWav(pcm));
await rm('assets/vm-sound.bin', { force: true });
const kept = sound.samples.reduce((n, s) => n + Object.keys(s.nibbles ?? {}).length, 0);
console.log(
  `${sound.sets.length} sets, ${sound.samples.length} samples, ${kept} blocks with kept nibbles`,
  sound.sets.map(
    (s) =>
      `${s.instruments.length} instruments, ${s.sounds.length} sounds, ${s.items.length} items`,
  ),
);
