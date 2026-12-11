// Stream bytes for the full tools image (docs/READABLE-GAME.md, step 451): the loader
// keeps the room tile and LZ streams, the scene table and the original bytes as source
// bytes (src/data/source-bytes.mjs) and takes the room tile sources from the asset, so
// only tools need the room tile pointer table at 8D:A41F.
import { romWriter, sharedWriter } from './image-content.mjs';
import { TILE_TABLE } from '../src/data/tiles.mjs';
import { BYTE_BITS, BYTE_MASK, HEX_RADIX, WORD_MASK } from '../src/constants/bits.mjs';

export function placeTileTable(rom, present, { streams }) {
  const put = romWriter(rom, present, 'tile_layout_changed');
  streams.forEach(({ address }, i) => {
    const pointer = (parseInt(address.replace(':', ''), HEX_RADIX) - 2) & WORD_MASK;
    put(TILE_TABLE + 2 * i, pointer & BYTE_MASK);
    put(TILE_TABLE + 2 * i + 1, pointer >> BYTE_BITS);
  });
}

// Every source segment, the original bytes among them.
export function placeSourceBytes(rom, present, { segments }) {
  const put = sharedWriter(rom, present, 'lz_layout_changed');
  for (const { start, bytes } of segments) bytes.forEach((v, k) => put(start + k, v));
}
