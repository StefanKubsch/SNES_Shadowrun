// Phase 3 structural signals, not a completion percentage or a data-flow proof.
// Scope: game/UI/script consumers. State providers, data, platform and device code
// retain separate migration contracts. Aliases through arbitrary calls are unproved.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
const { parse } = createRequire(import.meta.resolve('eslint'))('espree');
const ROOT = fileURLToPath(new URL('../', import.meta.url));
const CONSUMER_ROOTS = ['browser', 'game', 'frontend', 'intro', 'matrix', 'script', 'scripts'];
const RAW_IMPORTS = new Set([
  'workspaceMemory',
  'readStateByte',
  'writeStateByte',
  'readStateWord',
  'writeStateWord',
  'OBJECT_FIELDS',
]);
const BRIDGE_IMPORTS = new Set([
  ...RAW_IMPORTS,
  'workspaceMemory',
  'scratchWord',
  'scratchByte',
  'dataBankWord',
  'readBankListWord',
  'writeBankListWord',
]);
const BANK_METHODS = new Set(['read16Bank0', 'write16Bank0']);
// Each exception names a real remaining boundary. Adding another requires review;
// deleting its last use requires deleting the exception, too.
export const CONSUMER_BOUNDARIES = Object.freeze({
  'game/game-screen.mjs': {
    imports: ['writeStateByte'],
    phase: '5:presentation',
    reason: 'Screen setup still initializes the old transfer-channel workspace.',
  },
});
// State providers that still import a workspace bridge. Each names its contract and
// the completion group or later phase that removes it; the rules match the consumer
// boundaries (a new import or a stale entry fails the inventory).
// User decision 2026-12-04: an index past its table that the original resolves through
// its data bank is original behaviour and a permanent compatibility contract
// (ORIGINAL_INDEX_CONTRACT). It stays isolated in its provider and does not block a
// phase 3 group from closing.
export const ORIGINAL_INDEX_CONTRACT = 'contract:original-index';
export const PROVIDER_BOUNDARIES = Object.freeze({
  'state/matrix-text.mjs': {
    helpers: ['read16Bank0', 'workspaceMemory', 'write16Bank0'],
    phase: ORIGINAL_INDEX_CONTRACT,
    reason:
      'Text queue entries past the Matrix owner field keep the original word alias over the neighbouring owners.',
  },
  'state/object-lifecycle.mjs': {
    helpers: ['readBankListWord', 'writeBankListWord'],
    phase: ORIGINAL_INDEX_CONTRACT,
    reason:
      'Removal reads and writes the draw/tile lists through the data bank with full index carry, as the original; a word in work RAM is the named list word, any other stays a bus access.',
  },
  'state/objects.mjs': {
    helpers: ['dataBankWord'],
    phase: ORIGINAL_INDEX_CONTRACT,
    reason:
      'A script object index outside the table (such as none, FFFF) reads the word the original reaches through its data bank.',
  },
  'state/frame-control.mjs': {
    helpers: ['writeStateByte'],
    phase: ORIGINAL_INDEX_CONTRACT,
    reason:
      'Scene lists write the palette shadow (from 0D1E, object storage while they run) by byte offset; a long copy runs on past it over the following owners, as the original.',
  },
  'state/object-lists.mjs': {
    helpers: ['readStateWord', 'writeStateWord'],
    phase: ORIGINAL_INDEX_CONTRACT,
    reason:
      'An odd or out-of-span draw or tile list entry (a damaged index) reaches the two bytes of the original absolute access over whichever owners hold them.',
  },
  'state/object-sprites.mjs': {
    helpers: ['readStateWord'],
    phase: ORIGINAL_INDEX_CONTRACT,
    reason:
      'A wall table word outside its table (an object above or left of the map) reads the two bytes of the original long access in bank 7F over whichever owners hold them.',
  },
  'state/saved-script-variables.mjs': {
    helpers: ['readStateByte', 'writeStateByte'],
    phase: ORIGINAL_INDEX_CONTRACT,
    reason:
      'A script variable at an odd byte offset or past the field reaches the overlapping words and neighbouring work RAM bytes of the original long access in bank 7E with carry.',
  },
  'state/spell-selection.mjs': {
    helpers: ['readStateByte'],
    phase: ORIGINAL_INDEX_CONTRACT,
    reason:
      'A saved spell level reference outside the spell levels of the leader reads the work RAM byte the original long read in bank 7E reaches.',
  },
  'state/frontend-phase.mjs': {
    helpers: ['readStateByte'],
    phase: '3:state-boundaries',
    reason:
      'The phase words are taken once from the projected bytes on first access, so a word read before it is written holds what the original reads.',
  },
  'state/service-words.mjs': {
    helpers: ['readStateByte'],
    phase: '3:state-boundaries',
    reason:
      'Service words are taken once from the projected bytes on first access, so a word read before it is written holds what the original reads.',
  },
  'state/state-bar.mjs': {
    helpers: ['workspaceMemory', 'write16Bank0'],
    phase: '5:presentation',
    reason: 'Status bar tiles go into the window map buffer at an unwrapped run-time offset.',
  },
  'state/task-allocation.mjs': {
    helpers: ['write16Bank0'],
    phase: '3:state-boundaries',
    reason:
      'The compatibility task allocator copies the script arguments into the new frame of the task heap in bank zero.',
  },
  'state/topics.mjs': {
    helpers: ['readStateByte', 'writeStateByte'],
    phase: ORIGINAL_INDEX_CONTRACT,
    reason:
      'A topic or topic flag place past the list reaches the neighbouring work RAM bytes through the byte boundary (the long access in bank 7E with index carry; the dialog path unwrapped).',
  },
  'state/window-screen.mjs': {
    helpers: ['read16Bank0', 'workspaceMemory', 'write16Bank0'],
    phase: '5:presentation',
    reason: 'Window map composition reads and writes the map buffer at unwrapped run-time offsets.',
  },
  'state/workspace.mjs': {
    helpers: ['readStateByte', 'writeStateByte'],
    phase: '3:state-boundaries',
    reason: 'The address-resolving compatibility view itself, over the owner dispatch.',
  },
});
export function auditProviders(providers, boundaries = PROVIDER_BOUNDARIES) {
  const seen = new Map(providers.map(({ file, helpers }) => [file, helpers]));
  const unclassified = providers.flatMap(({ file, helpers }) =>
    helpers
      .filter((helper) => !boundaries[file]?.helpers.includes(helper))
      .map((helper) => `${file}:${helper}`),
  );
  const unused = Object.entries(boundaries).flatMap(([file, { helpers }]) =>
    helpers.filter((helper) => !seen.get(file)?.includes(helper)).map((h) => `${file}:${h}`),
  );
  return { unclassifiedProviders: unclassified, unusedProviderBoundaries: unused };
}
const list = (directory) =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? list(join(directory, entry.name))
      : entry.name.endsWith('.mjs')
        ? [join(directory, entry.name)]
        : [],
  );
const ast = (source) => parse(source, { ecmaVersion: 'latest', sourceType: 'module', loc: true });
const property = (node) => (node.computed ? node.property.value : node.property.name);
function walk(node, visit) {
  if (!node?.type) return;
  visit(node);
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach((child) => walk(child, visit));
    else if (value?.type) walk(value, visit);
  }
}
export function scanStateConsumer(source, file) {
  const findings = [];
  const add = (node, kind, symbol) =>
    findings.push({ file, line: node.loc.start.line, kind, symbol });
  walk(ast(source), (node) => {
    if (node.type === 'ExportNamedDeclaration' && node.source) {
      for (const specifier of node.specifiers)
        if (RAW_IMPORTS.has(specifier.local?.name))
          add(specifier, 'raw-export', specifier.local.name);
    }
    if (
      node.type === 'ExportAllDeclaration' &&
      /\/state\/(?:objects|workspace)\.mjs$/.test(node.source.value)
    )
      add(node, 'raw-namespace', '*');
    if (node.type === 'ImportDeclaration') {
      for (const specifier of node.specifiers) {
        const name = specifier.imported?.name;
        if (RAW_IMPORTS.has(name)) add(specifier, 'raw-import', name);
        if (
          specifier.type === 'ImportNamespaceSpecifier' &&
          /\/state\/(?:objects|workspace)\.mjs$/.test(node.source.value)
        )
          add(specifier, 'raw-namespace', specifier.local.name);
      }
    }
    if (node.type !== 'MemberExpression') return;
    const name = property(node);
    if (BANK_METHODS.has(name)) add(node, 'bank-method', name);
    if (
      node.computed &&
      (node.object.name === 'wram' ||
        (node.object.type === 'MemberExpression' && property(node.object) === 'wram'))
    )
      add(node, 'raw-index', 'wram');
  });
  return findings;
}
export function auditConsumerFindings(findings, boundaries = CONSUMER_BOUNDARIES) {
  const remaining = new Set(
    Object.entries(boundaries).flatMap(([file, boundary]) =>
      boundary.imports.map((symbol) => `${file}:${symbol}`),
    ),
  );
  const unclassified = findings.filter(({ file, kind, symbol }) => {
    const boundary = boundaries[file];
    if (kind === 'raw-import' && boundary?.imports.includes(symbol)) {
      remaining.delete(`${file}:${symbol}`);
      return false;
    }
    return true;
  });
  return { unclassified, unusedBoundaries: [...remaining] };
}
// The bridge helpers a state provider imports, and the bank zero bus methods it calls:
// those reach direct page and workspace bytes by address, so they are classified the
// same way.
export function scanStateProvider(source) {
  const tree = ast(source),
    helpers = tree.body
      .filter((node) => node.type === 'ImportDeclaration')
      .flatMap((node) => node.specifiers.map((s) => s.imported?.name))
      .filter((name) => BRIDGE_IMPORTS.has(name));
  walk(tree, (node) => {
    if (node.type === 'MemberExpression' && BANK_METHODS.has(property(node)))
      helpers.push(property(node));
  });
  return [...new Set(helpers)].sort();
}
export function gameStateInventory(root = ROOT) {
  const src = join(root, 'src'),
    stateFiles = list(join(src, 'state'));
  const relative = (path) => path.slice(src.length + 1).replaceAll('\\', '/');
  const providers = stateFiles
    .map((file) => ({
      file: relative(file),
      helpers: scanStateProvider(readFileSync(file, 'utf8')),
    }))
    .filter(({ helpers }) => helpers.length);
  const findings = CONSUMER_ROOTS.flatMap((dir) => list(join(src, dir))).flatMap((file) =>
    scanStateConsumer(readFileSync(file, 'utf8'), relative(file)),
  );
  const plan = JSON.parse(
    readFileSync(join(root, 'docs/PROJECT-STATUS.json'), 'utf8'),
  ).phase3_completion;
  return {
    completionAreas: plan.groups.map(({ id, status }) => ({ id, status })),
    stateModules: stateFiles.length,
    providersWithLegacyHelperImports: providers,
    consumerFindings: findings,
    ...auditConsumerFindings(findings),
    ...auditProviders(providers),
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const inventory = gameStateInventory();
  console.log(
    JSON.stringify(
      {
        completionAreas: inventory.completionAreas,
        stateModules: inventory.stateModules,
        providers: inventory.providersWithLegacyHelperImports.map(({ file, helpers }) => ({
          file,
          helpers,
          phase: PROVIDER_BOUNDARIES[file]?.phase,
        })),
        consumerFindings: inventory.consumerFindings.map((finding) => ({
          ...finding,
          boundary: CONSUMER_BOUNDARIES[finding.file],
        })),
        unclassified: inventory.unclassified,
        unusedBoundaries: inventory.unusedBoundaries,
        unclassifiedProviders: inventory.unclassifiedProviders,
        unusedProviderBoundaries: inventory.unusedProviderBoundaries,
        limits:
          'Static import/member checks only; arbitrary aliases, indirect calls and content/presentation bus reads require manual review. No completion percentage.',
      },
      null,
      2,
    ),
  );
  if (
    inventory.unclassified.length ||
    inventory.unusedBoundaries.length ||
    inventory.unclassifiedProviders.length ||
    inventory.unusedProviderBoundaries.length
  )
    process.exitCode = 1;
}
