import test from 'node:test';
import assert from 'node:assert/strict';
import { SPC700_OPS, spc700Length, decodeSpc700 } from './spc700-decode.mjs';
import { DRIVER, driverBytes, dispatchTargets, decodeDriver } from './sound-driver-source.mjs';
import { fileURLToPath } from 'node:url';
import { findMesen, prepareScript, runMesen } from './mesen.mjs';
import { rom } from './task-native-dialog-harness.mjs';

const bytes = driverBytes(Buffer.from(rom));
test('the uploaded sound driver, its command dispatch and reachable code are pinned', () => {
  assert.equal(SPC700_OPS.length, 256);
  assert.ok(SPC700_OPS.every((_, op) => [1, 2, 3].includes(spc700Length(op))));
  // F07F: Y=8000, A=97, X=0C55 to EFA5; the final IPL block starts ARAM 0200.
  const at = (0x81 & 0x7f) * 0x8000 + (0xf084 - 0x8000);
  assert.deepEqual([...rom.subarray(at, at + 8)], [0xa0, 0x00, 0x80, 0xa9, 0x97, 0xa2, 0x55, 0x0c]);
  assert.equal(bytes.length, 0xc55);
  // 02A7..02C5: new token on port 0 -> Y=port 1, operand of CALL 02C2 from both tables.
  const window = [...bytes.subarray(0x2a7 - 0x200, 0x2c8 - 0x200)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  assert.equal(window, '69f41cf098baf6da1ebaf4da1cc4f4f6c802c5c302f6e202c5c4023fc8025f4402');
  const targets = dispatchTargets(bytes);
  assert.equal(targets.length, 26);
  assert.deepEqual(targets.slice(0, 4), [0x619, 0x635, 0x688, 0x68d]);
  assert.equal(targets[0x19], 0xa00);
  const { instructions, external } = decodeDriver(bytes);
  assert.equal(instructions.length, 1513);
  assert.deepEqual(external, [0xffc0]);
  assert.equal(decodeSpc700(bytes, 0x200, 0x200).text, 'DI');
  assert.equal(decodeSpc700(bytes, 0x200, 0x2c2).text, 'CALL $02C8');
});

// Mesen executes the original driver: every observed successor of a driver
// instruction is either pc+length or its decoded target. The patched CALL
// at 02C2 reaches exactly the dispatch targets.
const { exe, reason } = findMesen();
test(
  'Mesen SPC execution agrees with the decoded instruction lengths',
  { skip: exe ? false : reason, timeout: 900000 },
  async () => {
    const script = prepareScript('trace-spc-exec.lua', { FRAMES: 1500 }),
      rows = [];
    let ended = false;
    const result = await runMesen(
      exe,
      fileURLToPath(new URL('../Shadowrun (E).smc', import.meta.url)),
      script,
      (line) => {
        if (line.startsWith('E '))
          rows.push(
            line
              .split(' ')
              .slice(1)
              .map((x) => parseInt(x, 16)),
          );
        else if (line.startsWith('END ')) ended = true;
      },
      { timeoutMs: 600000, keep: () => ended },
    );
    assert.equal(result.code, 0);
    assert.ok(ended);
    const targets = new Set(dispatchTargets(bytes)),
      ops = new Set();
    let checked = 0;
    for (const [pc, op, next] of rows) {
      if (pc < DRIVER.aram || pc >= DRIVER.aram + bytes.length) continue;
      assert.equal(bytes[pc - DRIVER.aram], op, 'unchanged opcode at ' + pc.toString(16));
      const d = decodeSpc700(bytes, DRIVER.aram, pc),
        m = SPC700_OPS[op].split(' ')[0];
      ops.add(op);
      checked++;
      if (pc === DRIVER.dispatchCall) {
        assert.ok(targets.has(next), 'dispatch target ' + next.toString(16));
        continue;
      }
      assert.ok(
        next === pc + d.length || next === d.target || /^(RET|RETI|JMP|TCALL|BRK|PCALL)$/.test(m),
        `${pc.toString(16)} ${d.text} -> ${next.toString(16)}`,
      );
    }
    assert.ok(checked > 900 && ops.size > 90, JSON.stringify({ checked, ops: ops.size }));
  },
);

// Every data byte of the original run up to the first room: the live cold start's
// requests (tools/sound-apu-schedule.mjs) name each set and sample load by the content
// whose bytes it sends, and those content lists equal the catalogued ROM block lists.
test('the sound catalog reproduces every data byte the game sends to the driver', async () => {
  const { soundCatalog, romReader } = await import('./sound-catalog.mjs');
  const { bootRequests, soundContent, listBytes } = await import('./sound-apu-schedule.mjs');
  const catalog = soundCatalog(Buffer.from(rom)),
    r = romReader(Buffer.from(rom));
  assert.deepEqual(
    catalog.map((d) => [d.directory, d.base.destination, d.base.bytes, d.items.length]),
    [
      [0x9ffeac, 0xefe, 49539, 22],
      [0x99ffc8, 0xefe, 29053, 2],
    ],
  );
  // Upload order of the first loads: directory 3 base, directory 0 base, item F8 of directory 0.
  const loads = bootRequests().filter((e) => e[0] === 'set' || e[0] === 'samples');
  assert.deepEqual(loads.slice(0, 3), [
    ['set', 3, false],
    ['set', 0, false],
    ['samples', 0xf8],
  ]);
  const romBytes = (l) => {
    const out = [];
    for (const c of l.chunks)
      if (c.kind === 'raw') out.push(...r.bytes(c.source, c.bytes));
      else for (let k = 0; k < c.count; k++) out.push(c.word & 255, c.word >>> 8);
    return Uint8Array.from(out);
  };
  const sets = soundContent().sets,
    set = (n) => sets.find((s) => s.number === n);
  for (const [list, catalogued] of [
    [set(3).base, catalog[1].base],
    [set(0).base, catalog[0].base],
    [set(0).items.find((i) => i.id === 0xf8).list, catalog[0].items.find((i) => i.id === 0xf8)],
  ]) {
    assert.equal(list.destination, catalogued.destination);
    assert.deepEqual(listBytes(list), romBytes(catalogued));
  }
});
