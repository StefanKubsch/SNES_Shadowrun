// One golden trace as a node:test (docs/STATE-MODEL-REBUILD.md). Each scenario has its
// own test file (tools/golden-<name>.test.mjs) so that the runner can take them in
// parallel. The replay also proves that live play touches no byte of the old
// workspace image without a named owner (docs/READABLE-GAME.md, phase 3 step 181).
import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from '../cartridge-harness.mjs';
import { scenario } from './scenarios.mjs';
import { replayScenario } from './trace.mjs';
import { observeRawWorkspace } from '../../src/state/objects.mjs';
import { observeOwnerResolution } from '../../src/state/workspace-words.mjs';

const TIMEOUT = 900000,
  HEX = 16;
// Owner fields still reached through an address. The NMI callback bank word joins
// the frontend owner's bank byte with the first byte of the scratch run at DP 71.
const ADDRESS_NAMED_OWNER_FIELDS = new Set(['nmiCallbackBank:70']);
export function goldenTest(name) {
  test(`the game replays the golden trace ${name} unchanged`, { timeout: TIMEOUT }, () => {
    const raw = new Set(),
      named = new Set(),
      stop = observeRawWorkspace((wram, at, write) =>
        raw.add(`${write ? 'W' : 'R'}${at.toString(HEX)}`),
      ),
      stopNamed = observeOwnerResolution((name, at) => named.add(`${name}:${at.toString(HEX)}`));
    let difference;
    try {
      difference = replayScenario(scenario(name), cartridge);
    } finally {
      stop();
      stopNamed();
    }
    assert.equal(difference, null, `golden trace ${name}: ${JSON.stringify(difference)}`);
    assert.deepEqual([...raw], [], `golden trace ${name} reached unowned workspace bytes`);
    assert.deepEqual(
      [...named].filter((field) => !ADDRESS_NAMED_OWNER_FIELDS.has(field)),
      [],
      `golden trace ${name} named owner fields by address`,
    );
  });
}
