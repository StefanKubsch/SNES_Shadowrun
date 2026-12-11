import { STATE_LAYOUT } from '../src/state/state-layout.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridgeMemory } from './cartridge-harness.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { detachCombat } from '../src/state/combat.mjs';
import { detachWindowsText } from '../src/state/windows-text.mjs';
import { detachObjectStorage, setObjectWord } from '../src/state/objects.mjs';
import { workspaceMemory } from '../src/state/workspace.mjs';
import { runnerLifecycleState } from '../src/state/runner-lifecycle.mjs';
import { partyState } from '../src/state/party.mjs';
import { runnerState } from '../src/state/runners.mjs';
import { jakeState } from '../src/state/jake.mjs';
import { runnerContent } from '../src/content/runners.mjs';
import { raiseMemberMagicPoints } from '../src/script/native-magic-points-raise.mjs';
import { raiseStateCountBody } from '../src/script/native-state-count-raise.mjs';
import { restoreRunnersBody } from '../src/script/native-runners-restore.mjs';
import { equipRunnerWeapon } from '../src/script/native-runner-weapon-equip.mjs';
import { leafArgument, FIRST_ARGUMENT } from '../src/system/native-leaf-support.mjs';
import * as W from '../src/data/wram.mjs';

const fixture = () => {
  const mem = cartridgeMemory();
  for (const detach of [detachSceneRoom, detachCombat, detachWindowsText, detachObjectStorage])
    detach(mem.wram);
  const state = runnerLifecycleState(mem.wram),
    party = partyState(mem),
    rows = runnerContent(mem);
  party.member(0).number = rows[0].object;
  setObjectWord(mem, 'number', 0, rows[0].object);
  setObjectWord(mem, 'record', 0, 0xffff);
  state.player = 0;
  state.objectArgument = 0;
  state.amount = 10;
  jakeState(mem).magic = 7;
  jakeState(mem).maxHealth = 33;
  return { mem, state, rows, raw: workspaceMemory(mem.wram), a: { mem } };
};
test('runner native raises capture inputs and publish aliased results only after success', () => {
  for (const magic of [false, true]) {
    const { mem, state, rows, a } = fixture();
    mem.write8(W.WRAM + W.RECORD_COUNT + 0xffff, 20);
    runnerState(mem, 0).magicPoints = 50;
    // Reading the member's record reference clobbers the shared arguments.
    const { record } = rows[0];
    Object.defineProperty(rows[0], 'record', {
      get() {
        state.objectArgument = 0xbeef;
        state.amount = 0;
        return record;
      },
    });
    if (magic) {
      assert.equal(raiseMemberMagicPoints(a), 0xbeef);
      assert.equal(runnerState(mem, 0).magicPoints, 60);
      assert.equal(state.resourceMaximum, 70);
    } else {
      raiseStateCountBody({ a });
      assert.equal(mem.read8(W.WRAM + W.RECORD_COUNT + 0xffff), 30);
      assert.equal(state.resourceMaximum, 33);
    }
  }
  const { mem, state, a } = fixture();
  partyState(mem).member(0).number = 0;
  state.resourceMaximum = 0x789a;
  assert.throws(
    () => raiseMemberMagicPoints(a),
    (e) => e.reason === 'task_native_cf2e_player_outside_group',
  );
  assert.equal(state.resourceMaximum, 0x789a);
  assert.throws(
    () => raiseStateCountBody({ a }),
    (e) => e.reason === 'task_cecb_endless_search',
  );
  assert.equal(state.resourceMaximum, 0x789a);
});
test('runner restoration keeps absent refill bytes and byte-only publication', () => {
  for (const present of [false, true]) {
    const { mem, state, rows, raw, a } = fixture(),
      first = rows[0].object / 7;
    raw.write16Bank0(0x68, 0xabcd);
    // The runners' actor records through the loaded catalogue.
    const runners = new Set(rows.map((row) => row.object / 7));
    mem.gameContent = {
      ...mem.gameContent,
      actors: mem.gameContent.actors.map((actor, index) =>
        runners.has(index) ? { ...actor, record: present && index === first ? 0xffff : 0 } : actor,
      ),
    };
    restoreRunnersBody({ a });
    assert.equal(raw.read16Bank0(0x68), present ? 0xab0e : 0xabcd);
    // Step 482: the unread record cursor at 6B to 6D is not published.
    assert.equal(raw.read16Bank0(0x6b), 0);
    if (present) assert.equal(runnerState(mem, 0).magicPoints, 70);
  }
});
// The member selection is the window owner's member index (state store); the item and
// parameter bytes are the call's arguments, so they are taken before it.
test('weapon callers take byte arguments and return the caller word', () => {
  const { mem, a, raw } = fixture();
  raw.write16Bank0(2, 0xab12);
  raw.write16Bank0(4, 0xcd34);
  raw.write16Bank0(6, 0xef56);
  raw.write16Bank0(STATE_LAYOUT.windowsText.memberIndex, 2);

  assert.equal(equipRunnerWeapon(a), leafArgument(a, FIRST_ARGUMENT));
  assert.deepEqual(
    { ...runnerState(mem, 1).weapon },
    { object: runnerContent(mem)[0].object, kind: 0x12, damage: 0x34, range: 0x56 },
  );
  assert.equal(raw.read16Bank0(2), 0xab12);
  assert.equal(raw.read16Bank0(4), 0xcd34);
  assert.equal(raw.read16Bank0(6), 0xef56);
});
