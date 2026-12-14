import { SoundtrackApu } from '../apu/soundtrack-apu.mjs';

export const createSessionApu = () => new SoundtrackApu();

export function sessionMusic(apu, transfer) {
  const effects = apu.takeEffectsOutput();
  transfer.push(effects.buffer);
  return { effects, music: apu.musicState() };
}
