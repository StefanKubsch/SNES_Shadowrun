import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  scanStateConsumer,
  scanStateProvider,
  auditConsumerFindings,
  auditProviders,
  gameStateInventory,
  ORIGINAL_INDEX_CONTRACT,
  PROVIDER_BOUNDARIES,
} from './game-state-inventory.mjs';

test('state consumer inventory catches raw imports, bank access and byte-image indexing', () => {
  const findings = scanStateConsumer(
    `
    import {readStateByte as read} from '../state/objects.mjs';
    import * as fields from '../state/objects.mjs';
    export {readStateWord as readWord} from '../state/objects.mjs';
    export * from '../state/workspace.mjs';
    const a = mem['read16Bank0'](0);
    const b = wram[1] + mem.wram[2];
    const harmless = 'readStateByte(wram, 1)';
    // mem.write16Bank0(0, 1);
  `,
    'game/new-state-leak.mjs',
  );
  assert.deepEqual(
    findings.map(({ kind, symbol }) => [kind, symbol]),
    [
      ['raw-import', 'readStateByte'],
      ['raw-namespace', 'fields'],
      ['raw-export', 'readStateWord'],
      ['raw-namespace', '*'],
      ['bank-method', 'read16Bank0'],
      ['raw-index', 'wram'],
      ['raw-index', 'wram'],
    ],
  );
  assert.equal(auditConsumerFindings(findings, {}).unclassified.length, findings.length);
  assert.deepEqual(
    scanStateConsumer(
      `import {objectWord} from '../state/objects.mjs';
    const x = state.words[0];`,
      'game/named.mjs',
    ),
    [],
  );
});

test('exceptions cannot hide a new raw operation or silently survive their removal', () => {
  const boundary = { 'browser/example.mjs': { imports: ['readStateByte'] } };
  const old = scanStateConsumer(
    `import {readStateByte} from '../state/objects.mjs';`,
    'browser/example.mjs',
  );
  assert.deepEqual(auditConsumerFindings(old, boundary), {
    unclassified: [],
    unusedBoundaries: [],
  });
  const changed = scanStateConsumer(
    `import {readStateByte,writeStateByte} from '../state/objects.mjs';
    mem.write16Bank0(0, 1);`,
    'browser/example.mjs',
  );
  assert.deepEqual(
    auditConsumerFindings(changed, boundary).unclassified.map((f) => f.symbol),
    ['writeStateByte', 'write16Bank0'],
  );
  assert.deepEqual(auditConsumerFindings([], boundary).unusedBoundaries, [
    'browser/example.mjs:readStateByte',
  ]);
  assert.deepEqual(
    auditConsumerFindings(old, {
      'browser/example.mjs': { imports: ['readStateByte', 'writeStateByte'] },
    }).unusedBoundaries,
    ['browser/example.mjs:writeStateByte'],
  );
});

test('live consumer boundaries and the phase 3 completion plan are explicit', () => {
  const inventory = gameStateInventory();
  assert.deepEqual(inventory.unclassified, []);
  assert.deepEqual(inventory.unusedBoundaries, []);
  assert.deepEqual(inventory.unclassifiedProviders, []);
  assert.deepEqual(inventory.unusedProviderBoundaries, []);
  const plan = JSON.parse(
    readFileSync(new URL('../docs/PROJECT-STATUS.json', import.meta.url), 'utf8'),
  ).phase3_completion;
  assert.equal(new Set(plan.groups.map((group) => group.id)).size, plan.groups.length);
  assert.ok(plan.groups.length > 0);
  for (const group of plan.groups) {
    assert.ok(['open', 'complete'].includes(group.status));
    assert.ok(group.scope && group.completion, group.id);
  }
  assert.ok(plan.exit_criteria.length > 0);
  assert.ok(!plan.review.open_decision, 'the 2026-12-04 decision is recorded');
  const contracts = Object.entries(PROVIDER_BOUNDARIES)
    .filter(([, boundary]) => boundary.phase === ORIGINAL_INDEX_CONTRACT)
    .map(([file]) => file)
    .sort();
  assert.deepEqual(contracts, [
    'state/frame-control.mjs',
    'state/matrix-text.mjs',
    'state/object-lifecycle.mjs',
    'state/object-lists.mjs',
    'state/object-sprites.mjs',
    'state/objects.mjs',
    'state/saved-script-variables.mjs',
    'state/spell-selection.mjs',
    'state/topics.mjs',
  ]);
  const listed = plan.groups.flatMap((group) => group.permanent_contracts ?? []).join('\n');
  for (const file of contracts) assert.match(listed, new RegExp(file.slice(6).replace('.', '\\.')));
  assert.ok(inventory.stateModules >= inventory.providersWithLegacyHelperImports.length);
});

test('provider boundaries reject new bridge imports and stale entries', () => {
  const boundaries = { 'state/example.mjs': { helpers: ['dataBankWord'], phase: '3:objects' } };
  assert.deepEqual(
    auditProviders([{ file: 'state/example.mjs', helpers: ['dataBankWord'] }], boundaries),
    { unclassifiedProviders: [], unusedProviderBoundaries: [] },
  );
  assert.deepEqual(
    auditProviders(
      [{ file: 'state/example.mjs', helpers: ['dataBankWord', 'workspaceMemory'] }],
      boundaries,
    ).unclassifiedProviders,
    ['state/example.mjs:workspaceMemory'],
  );
  assert.deepEqual(auditProviders([], boundaries).unusedProviderBoundaries, [
    'state/example.mjs:dataBankWord',
  ]);
});

test('providers that call bank zero bus methods are classified like bridge imports', () => {
  const source = `
    import { workspaceMemory, ownedField } from './workspace.mjs';
    export const set = (mem) => mem.write16Bank0(0xa2, mem['read16Bank0'](0));
  `;
  assert.deepEqual(scanStateProvider(source), ['read16Bank0', 'workspaceMemory', 'write16Bank0']);
  assert.deepEqual(scanStateProvider(`export const x = (mem) => mem.read16(0x7e0000);`), []);
});
