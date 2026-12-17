import { detachSceneWalls } from '../src/platform/scene-wall-buffers.mjs';
import { detachSceneTileWork } from '../src/platform/scene-tile-work.mjs';
import { detachSceneStacks } from '../src/platform/scene-stack-buffers.mjs';
import { detachSceneMaps } from '../src/platform/scene-map-buffers.mjs';
import { withBases } from './state-layout-fields.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { STATE_OWNERS, detachStateOwners } from '../src/state/state-owners.mjs';
import { OBJECT_PROJECTION_SCHEMA as OBJECT_SCHEMA } from '../src/state/objects.mjs';
import { blankMemory } from './state-storage-contract.mjs';

import { detachSpriteBuffer } from '../src/platform/sprite-buffer.mjs';
import { detachWindowBuffers } from '../src/platform/window-buffers.mjs';
import { detachMapEdges } from '../src/platform/map-edge-buffers.mjs';
import { detachScreenShadows } from '../src/platform/screen-shadows.mjs';
import { detachFrameRequests } from '../src/platform/frame-requests.mjs';
import { detachTransferBuffers } from '../src/platform/transfer-buffers.mjs';
import { detachPaletteBuffers } from '../src/platform/palette-buffers.mjs';
import { detachWindowEdges } from '../src/platform/window-edges.mjs';

const STATE = new URL('../src/state/', import.meta.url),
  PLATFORM = new URL('../src/platform/', import.meta.url);

test('registered owners are disjoint from each other and from the object table', () => {
  const owner = new Map();
  for (const [name, { base, count, bytes }] of Object.entries(withBases(OBJECT_SCHEMA)))
    for (let n = 0; n < count * bytes; n++) owner.set(base + n, `objects.${name}`);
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
  // Platform buffers with their own work owner, exported as its detach function or as
  // the owner itself (the sprite buffer wraps the state module's sprite list and is
  // counted there).
  const platform = readdirSync(PLATFORM).filter(
    (file) =>
      file.endsWith('.mjs') &&
      /^(?:export const |\s+)detach\w+ = owner\.detach|^export const \w+_OWNER = owner;/m.test(
        readFileSync(new URL(file, PLATFORM), 'utf8'),
      ),
  );
  const registered = new Set(STATE_OWNERS.map(({ detach }) => detach));
  assert.equal(registered.size, STATE_OWNERS.length);
  assert.equal(
    detaching.length + platform.length,
    STATE_OWNERS.length,
    [...detaching, ...platform].join(' '),
  );
});

// The projection reads the presentation buffers through their platform owners
// (docs/READABLE-GAME.md, phase 5 rule 1).
test('presentation buffers are registered by their platform owners', () => {
  const byName = new Map(STATE_OWNERS.map((owner) => [owner.name, owner]));
  for (const [name, detach] of [
    ['sprites', detachSpriteBuffer],
    ['windowBuffers', detachWindowBuffers],
    ['mapEdges', detachMapEdges],
    ['sceneMaps', detachSceneMaps],
    ['sceneStacks', detachSceneStacks],
    ['sceneWalls', detachSceneWalls],
    ['sceneTileWork', detachSceneTileWork],
    ['screenShadows', detachScreenShadows],
    ['windowEdges', detachWindowEdges],
    ['paletteBuffers', detachPaletteBuffers],
    ['transferBuffers', detachTransferBuffers],
    ['frameRequests', detachFrameRequests],
  ])
    assert.equal(byName.get(name)?.detach, detach, name);
});

test('detaching the registry gives every owner its own table', () => {
  const { wram } = blankMemory();
  detachStateOwners(wram);
  for (const { name, table, schema, project } of STATE_OWNERS)
    if (project) assert.notEqual(table(wram), undefined, name);
    else assert.deepEqual(Object.keys(table(wram)), Object.keys(schema), name);
});
