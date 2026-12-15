// Volume controls (docs/AUDIO-OUTPUT.md, "Volume controls"): an ideal amplifier per
// bus and for the whole output. Each control is a plain gain in whole decibels; the
// lowest position mutes. Music and effects may rise above the original level (user
// decision 2026-12-15: up to +12 dB, sized by tools/audio-peak-survey.mjs), the
// master control only lowers. 0 dB everywhere reproduces the original mix exactly.
export const VOLUME_MIN_DB = -40,
  BUS_MAX_DB = 12,
  MASTER_MAX_DB = 0;
const DB_PER_DECADE = 20,
  DECIMAL_BASE = 10;

export const VOLUME_CONTROLS = Object.freeze({
  master: Object.freeze({ max: MASTER_MAX_DB, key: 'shadowrun.audio.volume.master.1' }),
  music: Object.freeze({ max: BUS_MAX_DB, key: 'shadowrun.audio.volume.music.1' }),
  effects: Object.freeze({ max: BUS_MAX_DB, key: 'shadowrun.audio.volume.effects.1' }),
});

// A stored or chosen level in whole dB, clamped to the control's range; 0 dB by default.
export function volumeDb(name, value) {
  const n = value === null || value === undefined || value === '' ? 0 : Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.min(VOLUME_CONTROLS[name].max, Math.max(VOLUME_MIN_DB, Math.round(n)));
}

// The linear gain of a level: the lowest position mutes, 0 dB is exactly 1.
export const volumeGain = (db) =>
  db <= VOLUME_MIN_DB ? 0 : db === 0 ? 1 : DECIMAL_BASE ** (db / DB_PER_DECADE);

// The levels of all controls as linear gains for the audio worklet.
export const volumeGains = (levels) =>
  Object.fromEntries(Object.keys(VOLUME_CONTROLS).map((name) => [name, volumeGain(levels[name])]));
