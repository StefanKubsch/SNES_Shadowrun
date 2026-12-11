// Cartridge bytes of loaded content that only tools need (docs/READABLE-GAME.md, step
// 439): the product keeps the validated records; these placements write their bytes
// into the full image (tools/full-cartridge.mjs) and keep each layout check.
import { VmFault } from '../src/vm/memory.mjs';
import { romOffset } from '../src/data/rom-bytes.mjs';
import { characterSources } from '../src/data/character-sheets.mjs';
import { pictureRecords } from '../src/data/pictures.mjs';
import { ACTION_TABLE, actionRecords } from '../src/data/actions.mjs';
import {
  BLOCK_BYTES,
  TILESET_ATTRIBUTES,
  TILESET_BLOCKS,
  tilesetRecords,
} from '../src/data/tilesets.mjs';
import {
  ENTRY_BYTES as GRAPHIC_ENTRY_BYTES,
  GRAPHIC_TABLE,
  objectGraphicRecords,
} from '../src/data/object-graphics.mjs';
import {
  BOX_BYTES,
  HEADER_BYTES,
  OBJECT_TABLE,
  PART_BYTES,
  objectTypeRecords,
} from '../src/data/object-types.mjs';
import {
  GRAPHIC_SHARED,
  HEADER_PART_COUNT,
  ROW_DEPTH,
  HEADER_BOX_COUNT,
  HEADER_OFFSET,
  PART_FLIP,
} from './original-layout-constants.mjs';
import {
  NODE_BYTES,
  TEXT_TREE,
  leafWord,
  textEncoder,
  textPairRecords,
} from '../src/data/texts.mjs';
import {
  ROOM_ENTRY_BYTES,
  ROOM_RUNS,
  ROOM_TABLE,
  encodeRoom,
  roomRecords,
} from '../src/data/rooms.mjs';
import {
  BYTE_BITS,
  BYTE_MASK,
  HEX_RADIX,
  NIBBLE_BITS,
  WORD_BITS,
  WORD_MASK,
} from '../src/constants/bits.mjs';
import { LOROM_OFFSET } from '../src/constants/memory-map.mjs';

const PICTURE_SOURCE_FIRST_BANK = 0x8e,
  // An action record: speed, frame count, palette, four box bytes and height, eight
  // direction offsets, then the frame words.
  ACTION_FRAMES = 16;

// Writes one byte at a CPU address and marks it present. A byte that is
// already present means the asset no longer fits its layout (fault).
export const romWriter = (rom, present, fault) => (cpu, value) => {
  const o = romOffset(cpu);
  if (present[o]) throw new VmFault(fault, cpu);
  rom[o] = value;
  present[o] = 1;
};

// Reads a byte placed earlier; an absent one means the placement order broke.
export const placedReader = (rom, present) => (cpu) => {
  const o = romOffset(cpu);
  if (!present[o]) throw new VmFault('rom_byte_absent', cpu);
  return rom[o];
};

// The same reads and writes over an address image (tools and their tests).
export const imageSources = (rom, present) => ({
  read8(cpu) {
    const o = romOffset(cpu);
    if (!present[o]) throw new VmFault('rom_byte_absent', cpu);
    return rom[o];
  },
  write(start, bytes) {
    rom.set(bytes, romOffset(start));
  },
});

// A writer that accepts a byte already present only with the same value: the loader
// writes the original bytes of assets/vm-original-bytes.json that no placement of its
// own writes. A different value means that asset needs regenerating.
export const sharedWriter = (rom, present, fault) => (cpu, value) => {
  const o = romOffset(cpu);
  if (present[o] && rom[o] !== value) throw new VmFault(fault, cpu);
  rom[o] = value;
  present[o] = 1;
};

// Copies character transfer records; a range must stay in ROM, and a byte another
// placement wrote first (object graphics share some) must keep its value.
export function placeCharacterBytes(rom, present, sources) {
  for (const { token, bytes } of sources)
    bytes.forEach((value, k) => {
      const address = token + k,
        o = romOffset(address);
      if ((address & WORD_MASK) < LOROM_OFFSET || (present[o] && rom[o] !== value))
        throw new VmFault('vram_layout_changed', address);
      rom[o] = value;
      present[o] = 1;
    });
  return sources;
}
export const placeVramTiles = (rom, present, { ranges }, sheets) =>
  placeCharacterBytes(rom, present, characterSources(ranges, sheets));

// A picture: shadow byte before it, tile count, tile words, then its layout.
export function placePictureBytes(rom, present, records) {
  const write = romWriter(rom, present, 'picture_layout_changed');
  for (const r of records) {
    if (r.shadow !== null) write(r.address - 1, r.shadow & BYTE_MASK);
    [
      r.tiles.length,
      ...r.tiles.flatMap((pair) =>
        pair.flatMap((half) => {
          const w = half.source | (half.bank - PICTURE_SOURCE_FIRST_BANK);
          return [w & BYTE_MASK, w >> BYTE_BITS];
        }),
      ),
      r.width,
      r.height,
      (r.rows << NIBBLE_BITS) | r.columns,
      ...r.cells,
    ].forEach((v, k) => write(r.address + k, v));
  }
  return records;
}
export const placePictures = (rom, present, asset) =>
  placePictureBytes(rom, present, pictureRecords(asset));

// The action lists, records, the zero fill up to the kind table and the kind table.
export function placeActionBytes(rom, present, motion, { blocks }) {
  const write = sharedWriter(rom, present, 'action_layout_changed'),
    word = (at, value) => {
      write(at, value & BYTE_MASK);
      write(at + 1, value >> BYTE_BITS);
    };
  blocks.forEach((block, n) => {
    const base = motion.layout[n];
    if (block.actions)
      block.actions.forEach((r, k) => word(base + 2 * k, motion.layout[r] & WORD_MASK));
    else {
      const h = motion.headers.get(base & WORD_MASK);
      [h.speed, h.frameCount, h.palette, ...h.box, h.height, ...h.offsets].forEach((v, k) =>
        write(base + k, v),
      );
      h.frames.forEach((frame, k) => word(base + ACTION_FRAMES + 2 * k, frame));
    }
  });
  for (let at = motion.end; at < ACTION_TABLE; at++) write(at, 0);
  motion.kindLists.forEach((list, k) => word(ACTION_TABLE + 2 * k, list));
  return motion;
}
export const placeActions = (rom, present, asset) =>
  placeActionBytes(rom, present, actionRecords(asset), asset);

// The rooms of each run with the zero fill to its end, then the entrance table. The
// asset must be unchanged by roomRecords, which turns its rows into records.
export function placeRoomBytes(rom, present, layout, { entries, rooms }) {
  const write = sharedWriter(rom, present, 'room_layout_changed'),
    word = (at, value) => {
      write(at, value & BYTE_MASK);
      write(at + 1, value >> BYTE_BITS);
    };
  for (const [start, end] of ROOM_RUNS) {
    let last = start;
    rooms.forEach((room, n) => {
      const at = layout.headers[n];
      if (at < start || at >= end) return;
      const bytes = encodeRoom(room, at & WORD_MASK);
      bytes.forEach((v, k) => write(at + k, v));
      last = Math.max(last, at + bytes.length);
    });
    while (last < end) write(last++, 0);
  }
  entries.forEach((e, n) => {
    const at = ROOM_TABLE + ROOM_ENTRY_BYTES * n;
    word(at, layout.entryTokens[n]);
    write(at + 2, e.direction);
    [e.x, e.y, e.z].forEach((v, k) => word(at + 3 + 2 * k, v));
  });
  return layout;
}
export const placeRooms = (rom, present, asset) =>
  placeRoomBytes(rom, present, roomRecords(structuredClone(asset)), asset);

// The text tree words, then every encoded text at its address.
export function placeTextBytes(rom, present, { tree, texts }) {
  const write = romWriter(rom, present, 'text_layout_changed'),
    encode = textEncoder(tree);
  tree.forEach((node, i) =>
    node.forEach((c, b) => {
      const v = typeof c === 'number' ? NODE_BYTES * c : leafWord(c);
      write(TEXT_TREE + NODE_BYTES * i + 2 * b, v & BYTE_MASK);
      write(TEXT_TREE + NODE_BYTES * i + 2 * b + 1, v >> BYTE_BITS);
    }),
  );
  for (const { address, text } of texts) {
    const cpu = parseInt(address.replace(':', ''), HEX_RADIX);
    encode(text).forEach((v, k) => write(cpu + k, v));
  }
}
export function placeTexts(rom, present, asset) {
  const records = textPairRecords(asset);
  placeTextBytes(rom, present, asset);
  return records;
}

// Each graphic (size, attribute, then per cell its depth byte where it has one and its
// word) and its long table pointer. Another placement may have written a byte first
// only with the same value: the sheets share 8D:FD78 to FDB7, and the loader takes the
// original byte 8C:FFFE from assets/vm-original-bytes.json.
export function placeObjectGraphicBytes(rom, present, { graphics }) {
  const write = (cpu, value) => {
    const o = romOffset(cpu);
    if (present[o] && rom[o] !== value)
      throw new VmFault(
        cpu >= GRAPHIC_SHARED[0] && cpu < GRAPHIC_SHARED[1]
          ? 'graphic_shared_byte_changed'
          : 'graphic_layout_changed',
        cpu,
      );
    rom[o] = value;
    present[o] = 1;
  };
  graphics.forEach((g, n) => {
    const entry = GRAPHIC_TABLE + GRAPHIC_ENTRY_BYTES * n;
    [g.token & BYTE_MASK, (g.token >> BYTE_BITS) & BYTE_MASK, g.token >> WORD_BITS].forEach(
      (v, k) => write(entry + k, v),
    );
    let at = g.token,
      depth = 0,
      tile = 0;
    write(at++, ((g.columns - 1) << NIBBLE_BITS) | (g.rows - 1));
    write(at++, g.attribute | (g.rowDepth ? ROW_DEPTH : 0));
    for (let r = 0; r < g.rows; r++)
      for (let c = 0; c < g.columns; c++) {
        if (!g.rowDepth || c === 0) write(at++, g.depths[depth++]);
        write(at++, g.tiles[tile] & BYTE_MASK);
        write(at++, g.tiles[tile++] >> BYTE_BITS);
      }
  });
}
export function placeObjectGraphics(rom, present, asset) {
  const records = objectGraphicRecords(asset);
  placeObjectGraphicBytes(rom, present, records);
  return records;
}

// Each definition (part count, three position words, box count, parts, boxes) and its
// table word.
export function placeObjectTypeBytes(rom, present, records) {
  const write = sharedWriter(rom, present, 'object_layout_changed'),
    word = (at, value) => {
      write(at, value & BYTE_MASK);
      write(at + 1, value >> BYTE_BITS);
    };
  records.forEach((t, n) => {
    word(OBJECT_TABLE + 2 * n, t.token & WORD_MASK);
    write(t.token + HEADER_PART_COUNT, t.parts.length);
    t.positions.forEach((position, k) => word(t.token + HEADER_OFFSET + 2 * k, position));
    write(t.token + HEADER_BOX_COUNT, t.boxes.length);
    t.parts.forEach((p, i) => {
      const q = t.token + HEADER_BYTES + PART_BYTES * i;
      word(q, p.graphic | (p.flip ? PART_FLIP : 0));
      [p.column, p.row, p.depth].forEach((v, k) => write(q + 2 + k, v));
    });
    t.boxes.forEach((b, i) => {
      const q = t.token + HEADER_BYTES + PART_BYTES * t.parts.length + BOX_BYTES * i;
      [b.x & BYTE_MASK, b.x_size, b.y & BYTE_MASK, b.y_size, b.z & BYTE_MASK, b.z_size].forEach(
        (v, k) => write(q + k, v),
      );
    });
  });
  return records;
}
export const placeObjectTypes = (rom, present, asset) =>
  placeObjectTypeBytes(rom, present, objectTypeRecords(asset));

// Each tileset's block words and attribute bytes, and both pointer tables.
export function placeTilesetBytes(rom, present, { sets }) {
  const write = sharedWriter(rom, present, 'tileset_layout_changed'),
    word = (at, value) => {
      write(at, value & BYTE_MASK);
      write(at + 1, value >> BYTE_BITS);
    };
  sets.forEach((set, n) => {
    word(TILESET_BLOCKS + 2 * n, set.blocksToken & WORD_MASK);
    word(TILESET_ATTRIBUTES + 2 * n, set.attributesToken & WORD_MASK);
    set.blocks.forEach(({ attribute, words }, b) => {
      words.forEach((value, i) => word(set.blocksToken + BLOCK_BYTES * b + 2 * i, value));
      write(set.attributesToken + b, attribute);
    });
  });
  return { sets };
}
export const placeTilesets = (rom, present, asset) =>
  placeTilesetBytes(rom, present, tilesetRecords(asset));
