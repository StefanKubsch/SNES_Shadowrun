// Count notices down in reverse slot order and retire windows when they expire.
// Effect duration, probability and sound choices retain the original random draws.
import { noticeState } from '../state/notices.mjs';
import { soundState } from '../state/sound.mjs';
import { noticeEffectSound } from '../content/notices.mjs';
import { sceneRuntime } from '../system/scene-runtime.mjs';
import { randomBelow, randomWord } from '../system/random.mjs';
import { playSoundEffect } from '../system/sound-effects.mjs';
import { releaseWindowAt } from './window-release.mjs';
import { WORD_MASK, WORD_SIGN } from '../constants/bits.mjs';
const EFFECT_CHOICES = 3,
  EFFECT_CHANCE = 0x3333,
  EFFECT_LEVEL = 0x20,
  EFFECT_VOICES = 3;

export function* noticeTimeoutSequence(h, events) {
  const { mem, port } = sceneRuntime(h),
    state = noticeState(mem.wram),
    sound = soundState(mem.wram);
  for (let index = state.slots.length - 1; index >= 0; index--) {
    const slot = state.slots[index],
      window = slot.window;
    if (window & WORD_SIGN) continue;
    const frames = (slot.frames - 1) & WORD_MASK;
    yield () => {
      slot.frames = frames;
    };
    if (frames) continue;
    yield* releaseWindowAt(h, events, window);
    yield () => {
      slot.window = WORD_MASK;
    };
  }
  yield () => {
    const frames = state.effectFrames;
    if (!frames) return;
    state.effectFrames = frames - 1;
    const chance = randomWord(mem, port);
    sound.object = chance;
    if (chance >= EFFECT_CHANCE) return;
    sound.effect = EFFECT_CHOICES;
    const effect = noticeEffectSound(mem, randomBelow(mem, port, EFFECT_CHOICES));
    sound.object = WORD_MASK;
    sound.effect = effect;
    sound.level = EFFECT_LEVEL;
    sound.voices = EFFECT_VOICES;
    playSoundEffect(mem, port, {
      object: WORD_MASK,
      effect,
      level: EFFECT_LEVEL,
      voices: EFFECT_VOICES,
    });
  };
}
