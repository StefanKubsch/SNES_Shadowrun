// RIFF WAV writer of the sound extraction (tools/extract-sound.mjs); the format and
// its reader live in src/platform/audio/brr.mjs.
import {
  WAV_RATE,
  TAG_BYTES,
  CHUNK_HEADER_BYTES,
  CHUNK_SIZE,
  WAVE_TAG,
  FMT_CHUNK,
  FMT_BYTES,
  FMT_FORMAT,
  FMT_CHANNELS,
  FMT_RATE,
  FMT_BITS,
  FORMAT_PCM,
  CHANNELS,
  SAMPLE_BYTES,
  SAMPLE_BITS,
} from '../src/platform/audio/brr.mjs';

const DATA_CHUNK = FMT_CHUNK + CHUNK_HEADER_BYTES + FMT_BYTES,
  PCM_START = DATA_CHUNK + CHUNK_HEADER_BYTES,
  FMT_BYTE_RATE = 8,
  FMT_BLOCK_ALIGN = 12;

// 16-bit mono PCM WAV at WAV_RATE. The rate is nominal: the sounds set the
// playback pitch.
export function writeWav(pcm) {
  const dataBytes = SAMPLE_BYTES * pcm.length,
    bytes = new Uint8Array(PCM_START + dataBytes),
    view = new DataView(bytes.buffer);
  const tag = (at, text) => {
    for (let i = 0; i < TAG_BYTES; i++) bytes[at + i] = text.charCodeAt(i);
  };
  const fmt = FMT_CHUNK + CHUNK_HEADER_BYTES;
  tag(0, 'RIFF');
  view.setUint32(CHUNK_SIZE, PCM_START - CHUNK_HEADER_BYTES + dataBytes, true);
  tag(WAVE_TAG, 'WAVE');
  tag(FMT_CHUNK, 'fmt ');
  view.setUint32(FMT_CHUNK + CHUNK_SIZE, FMT_BYTES, true);
  view.setUint16(fmt + FMT_FORMAT, FORMAT_PCM, true);
  view.setUint16(fmt + FMT_CHANNELS, CHANNELS, true);
  view.setUint32(fmt + FMT_RATE, WAV_RATE, true);
  view.setUint32(fmt + FMT_BYTE_RATE, SAMPLE_BYTES * WAV_RATE, true);
  view.setUint16(fmt + FMT_BLOCK_ALIGN, SAMPLE_BYTES, true);
  view.setUint16(fmt + FMT_BITS, SAMPLE_BITS, true);
  tag(DATA_CHUNK, 'data');
  view.setUint32(DATA_CHUNK + CHUNK_SIZE, dataBytes, true);
  pcm.forEach((v, i) => view.setInt16(PCM_START + SAMPLE_BYTES * i, v, true));
  return bytes;
}
