import { withBases } from './state-layout-fields.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { STATE_OWNERS, detachStateOwners } from '../src/state/state-owners.mjs';
import { OBJECT_FIELDS, OBJECT_SLOTS } from '../src/state/objects.mjs';
import { blankMemory } from './state-storage-contract.mjs';

const STATE = new URL('../src/state/', import.meta.url);

test('registered owners are disjoint from each other and from the object table', () => {
  const owner = new Map();
  for (const [name, base] of Object.entries(OBJECT_FIELDS))
    for (let n = 0; n < OBJECT_SLOTS * 2; n++) owner.set(base + n, `objects.${name}`);
  for (const { name, schema } of STATE_OWNERS)
    for (const [field, { base, count, bytes = 2, stride = bytes }] of Object.entries(
      withBases(schema),
    ))
      for (let i = 0; i < count; i++)
        for (let b = 0; b < bytes; b++) {
          const at = base + i * stride + b,
            here = `${name}.${field}`;
          assert.equal(owner.get(at), undefined, `${here} overlaps ${owner.get(at)} at ${at}`);
          owner.set(at, here);
        }
});

test('every state module that detaches an owner is in the registry', () => {
  const detaching = readdirSync(STATE)
    .filter((file) => file.endsWith('.mjs') && !['objects.mjs', 'state-owners.mjs'].includes(file))
    .filter((file) =>
      /^export (?:function|const) detach\w+|^\s+detach\w+ = owner\.detach/m.test(
        readFileSync(new URL(file, STATE), 'utf8'),
      ),
    );
  const registered = new Set(STATE_OWNERS.map(({ detach }) => detach));
  assert.equal(registered.size, STATE_OWNERS.length);
  assert.equal(detaching.length, STATE_OWNERS.length, detaching.join(' '));
});

test('detaching the registry gives every owner its own table', () => {
  const { wram } = blankMemory();
  detachStateOwners(wram);
  for (const { name, table, schema } of STATE_OWNERS)
    assert.deepEqual(Object.keys(table(wram)), Object.keys(schema), name);
});
