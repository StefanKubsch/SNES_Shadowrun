import { DSP_SAMPLE_RATE, PalAudioOutput } from './audio-output.mjs';

const AMPLITUDE_DB_FACTOR = 20;

// Evaluate the actual FIR and IIR coefficients without running or changing playback.
// Presentation headroom is excluded so that the chart compares tone, not volume.
export function audioFrequencyResponse(id, frequencies) {
  const circuit = new PalAudioOutput(id);
  return frequencies.map((frequency) => {
    if (!Number.isFinite(frequency) || frequency <= 0 || frequency > DSP_SAMPLE_RATE / 2)
      throw new RangeError('Frequency must be within the positive PCM baseband');
    const theta = (2 * Math.PI * frequency) / DSP_SAMPLE_RATE;
    let re = 0,
      im = 0;
    for (let tap = 0; tap < circuit.coefficients.length; tap++) {
      re += circuit.coefficients[tap] * Math.cos(theta * tap);
      im -= circuit.coefficients[tap] * Math.sin(theta * tap);
    }
    let magnitude = Math.hypot(re, im);
    for (const stage of [circuit.input, circuit.output]) {
      if (!stage) continue;
      magnitude *=
        (stage.b * 2 * Math.sin(theta / 2)) /
        Math.hypot(1 - stage.a * Math.cos(theta), stage.a * Math.sin(theta));
    }
    return AMPLITUDE_DB_FACTOR * Math.log10(magnitude);
  });
}
