// Fetch independent package files concurrently without changing reconstruction order.
import { TEXT_EDITS_FILE } from '../data/text-edits.mjs';
import { ROOM_TILE_EDITS_FILE } from '../data/room-tile-edits.mjs';
import { CHARACTER_EDITS_FILE } from '../data/character-edits.mjs';
import { MAP_EDITS_FILE } from '../data/map-edits.mjs';
import { SCENE_EDITS_FILE } from '../data/scene-edits.mjs';

const CONCURRENCY = 6;
const DISCOVERY_FILES = new Set([
  'vm-cartridge.json',
  'vm-tiles.json',
  'vm-vram.json',
  'vm-lz.json',
  'vm-sound.json',
]);
const SUPPORT_FILES = [
  TEXT_EDITS_FILE,
  ROOM_TILE_EDITS_FILE,
  CHARACTER_EDITS_FILE,
  MAP_EDITS_FILE,
  SCENE_EDITS_FILE,
];
const PACKAGE_FILE =
  /^(?:vm-[a-z0-9-]+\.(?:json|bin|bmp)|scripts\.json|vm-samples\/[0-9a-f]{6}\.wav)$/i;

export function createAssetReader(base, fetchFile = fetch) {
  const cache = new Map(),
    queue = [];
  let active = 0;

  function discover(value, key) {
    if (typeof value === 'string') {
      if ((key === 'file' || key === 'sheets') && PACKAGE_FILE.test(value)) enqueue(value);
    } else if (value && typeof value === 'object') {
      for (const [childKey, child] of Object.entries(value))
        discover(child, key === 'sheets' ? key : childKey);
    }
  }
  function pump() {
    while (active < CONCURRENCY && queue.length) {
      const job = queue.shift();
      active++;
      (async () => {
        const response = await fetchFile(new URL(job.name, base));
        if (!response.ok) throw Error(`Game data missing: ${job.name}`);
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (DISCOVERY_FILES.has(job.name)) {
          // Malformed content is reported by its normal consumer, in stage order.
          try {
            discover(JSON.parse(new TextDecoder().decode(bytes)));
          } catch {
            /* No dependencies. */
          }
          if (job.name === 'vm-cartridge.json') for (const name of SUPPORT_FILES) enqueue(name);
        }
        return bytes;
      })()
        .then(job.resolve, job.reject)
        .finally(() => {
          active--;
          pump();
        });
    }
  }
  function enqueue(name) {
    let job = cache.get(name);
    if (!job) {
      job = { name };
      job.promise = new Promise((resolve, reject) => {
        job.resolve = resolve;
        job.reject = reject;
      });
      // Speculation must not create an unhandled rejection before its stage reads it.
      job.promise.catch(() => {});
      cache.set(name, job);
      queue.push(job);
      pump();
    }
    return job;
  }
  return {
    read(name) {
      const job = enqueue(name);
      const index = queue.indexOf(job);
      if (index > 0) {
        queue.splice(index, 1);
        queue.unshift(job);
      }
      return job.promise;
    },
    release() {
      cache.clear();
    },
  };
}
