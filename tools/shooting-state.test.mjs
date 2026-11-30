import test from 'node:test';
import assert from 'node:assert/strict';
import { cartridge } from './cartridge-harness.mjs';
import { VmMemory } from '../src/vm/memory.mjs';
import { shootingState } from '../src/state/shooting.mjs';
import { detachCombat } from '../src/state/combat.mjs';
import { detachSceneRoom } from '../src/state/scene-room.mjs';
import { runnerState } from '../src/state/runners.mjs';
import { jakeState } from '../src/state/jake.mjs';
import { runnerContent } from '../src/content/runners.mjs';
import { setObjectWord } from '../src/state/objects.mjs';
import { shootAtGloveTargetSequence, shootAtObjectSequence } from '../src/game/object-shoot.mjs';
import * as W from '../src/data/wram.mjs';

for (const detached of [false, true]) {
  test(`shooting preserves shared bonus, sound and hit aliases (${detached})`, () => {
    const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
    if (detached) {
      detachCombat(mem.wram);
      detachSceneRoom(mem.wram);
    }
    const state = shootingState(mem);
    state.record = 0xabcd;
    state.recordBank = 0x1234;
    state.unarmedBonus = 0x5678;
    assert.equal(state.closeBonus, 0xabcd);
    assert.equal(state.recordBank, 0x7834);
    state.closeBonus = 0x1ffff;
    assert.equal(state.record, 0xffff);
    state.hit.sound.level = 321;
    state.hit.sound.voices = 654;
    assert.equal(state.bonusArgument, 321);
    assert.equal(state.kindArgument, 654);
    mem.write16(W.WRAM + W.PLAYER_OBJECT, 12);
    mem.write16(W.WRAM + W.GLOVE_TARGET_OBJECT, 14);
    assert.equal(state.hit.player, 12);
    assert.equal(state.glove.targetObject, 14);
    // A negative target skips the weapon and sight work. The result remains a
    // live reread at the yielded completion, as for waiting hit notices.
    state.actorArgument = 12;
    state.targetArgument = 0xffff;
    state.damage = 789;
    const shot = shootAtObjectSequence({ a: { mem } }, []);
    const finish = shot.next();
    assert.equal(state.hit.result, 0);
    state.hit.result = 5;
    finish.value();
    assert.equal(shot.next().done, true);
    assert.equal(state.actorArgument, 5);
    assert.equal(state.damage, 789);
  });
  test(
    'own weapon publishes named skills and signed range before absent-target exit (' +
      detached +
      ')',
    () => {
      const mem = new VmMemory(cartridge.rom, undefined, null, cartridge.present);
      if (detached) {
        detachCombat(mem.wram);
        detachSceneRoom(mem.wram);
      }
      const state = shootingState(mem),
        runner = runnerState(mem, 0),
        jake = jakeState(mem);
      setObjectWord(mem, 'number', 0, runnerContent(mem)[0].object);
      state.hit.player = 0;
      state.glove.targetTag = 0xffff;
      jake.skills.firearms = 5;
      jake.skills.unarmedCombat = 7;
      jake.skills.armedCombat = 6;
      runner.weapon.kind = 2;
      runner.weapon.damage = 9;
      runner.weapon.range = 0x80;
      const sequence = shootAtGloveTargetSequence({ a: { mem } }, []);
      const finish = sequence.next();
      assert.equal(finish.done, false);
      assert.deepEqual([state.closeBonus, state.unarmedBonus, state.rangedBonus], [5, 7, 3]);
      assert.deepEqual([state.kind, state.damage, state.penalty], [2, 9, 0xff80]);
      finish.value();
      assert.equal(sequence.next().done, true);
    },
  );
}
