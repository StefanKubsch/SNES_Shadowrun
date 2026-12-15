// The cartridge bytes the product still reads in original form (user decision
// 2026-12-08, docs/READABLE-GAME.md): original-index contracts and other exceptional
// reads without a loaded record. Replays every golden scenario and the live benchmark
// over the full image and records each ROM byte that reaches VmMemory.read8; the
// product loader keeps only these bytes (src/data/original-bytes.mjs). Run by hand
// when a change needs new original bytes: node tools/extract-original-bytes.mjs
import { writeFileSync } from 'node:fs';
import { VmMemory } from '../src/vm/memory.mjs';
import { cartridge } from './cartridge-harness.mjs';
import { SCENARIOS, scenario } from './golden/scenarios.mjs';
import { replayScenario } from './golden/trace.mjs';
import { liveBenchmark } from './live-benchmark.mjs';
import { hex, label, romOffset } from '../src/data/rom-bytes.mjs';
import { ORIGINAL_BYTES_FILE } from '../src/data/original-bytes.mjs';
import { BYTE_HEX_DIGITS, WORD_BITS, WORD_MASK } from '../src/constants/bits.mjs';
import {
  BANK_WITHOUT_IO,
  LOROM_OFFSET,
  MIRROR_BANK_MASK,
  ROM_BANK_COUNT,
} from '../src/constants/memory-map.mjs';

// A read that reaches the ROM array: LoROM banks 00-1F and 80-9F from 8000.
const isCartridgeByte = (address) => {
  const bank = address >>> WORD_BITS;
  return (
    !(bank & BANK_WITHOUT_IO) &&
    (address & WORD_MASK) >= LOROM_OFFSET &&
    (bank & MIRROR_BANK_MASK) < ROM_BANK_COUNT
  );
};
// Unequipping searches one row past the 13 runner rows (src/game/runner-equipment.mjs)
// and then reads the default equipment row 80:9811 (src/content/runners.mjs). The
// loader's packed-run preparation fetches words past stream ends into bytes only tools
// place (src/data/original-bytes.mjs): an object graphic at 81:FFF2, the script bytecode
// at 82:D7B8, the first object type at 8A:883E, two portrait bytes at 87:FFB4 and
// 89:C1AA, seven palette bytes and the filler byte 8A:FFFB (docs/READABLE-GAME.md, step 450).
// Script 1F7 (learning a spell) asks for the state property of actor FFFF, the no-actor
// value, and ORs the answer away; the original reads its record word at 8E:B01F, one entry
// past the actor table (user recording 2026-12-15).
const CONTRACT_RANGES = [
  [0x809811, 8],
  [0x81ff1a, 1],
  [0x81fff2, 1],
  [0x82d7b8, 1],
  [0x84fd0b, 1],
  [0x84feee, 1],
  [0x85ebc0, 1],
  [0x86fa31, 1],
  [0x87ffb4, 1],
  [0x888598, 1],
  [0x89c1aa, 1],
  [0x89e04e, 1],
  [0x8a883e, 1],
  [0x8afffb, 1],
  [0x8eb01f, 2],
];
const read = VmMemory.prototype.read8,
  seen = new Map();
VmMemory.prototype.read8 = function (address) {
  const value = read.call(this, address);
  if (this.rom === cartridge.rom && isCartridgeByte(address)) seen.set(romOffset(address), address);
  return value;
};
for (const { name } of SCENARIOS) {
  const difference = replayScenario(scenario(name), cartridge);
  if (difference) throw Error(`golden trace ${name} differs: ${JSON.stringify(difference)}`);
}
await liveBenchmark();
VmMemory.prototype.read8 = read;
// Regular paths the recorded runs do not reach, with their original reads.
for (const [address, length] of CONTRACT_RANGES)
  for (let n = 0; n < length; n++) seen.set(romOffset(address + n), address + n);
// Bytes the package leaves out (code) stay absent in the product as well.
for (const offset of seen.keys()) if (!cartridge.present[offset]) seen.delete(offset);

// Contiguous runs of the recorded bytes as CPU address and hex bytes.
const runs = [];
for (const [offset, address] of [...seen].sort((a, b) => a[0] - b[0])) {
  const last = runs.at(-1);
  if (last && last.end === offset) {
    last.bytes.push(cartridge.rom[offset]);
    last.end++;
  } else runs.push({ address, end: offset + 1, bytes: [cartridge.rom[offset]] });
}
writeFileSync(
  new URL(`../assets/${ORIGINAL_BYTES_FILE}`, import.meta.url),
  JSON.stringify(
    {
      format: 'shadowrun-original-bytes-1',
      scope:
        'Cartridge bytes the product reads in original form, recorded over all golden scenarios and the live benchmark, plus the regular paths those runs do not reach (tools/extract-original-bytes.mjs). Every other cartridge read reports rom_byte_absent.',
      runs: runs.map((run) => ({
        address: label(run.address),
        hex: run.bytes.map((v) => hex(v, BYTE_HEX_DIGITS)).join(''),
      })),
    },
    null,
    2,
  ) + '\n',
);
console.log(`${seen.size} bytes in ${runs.length} runs`);
