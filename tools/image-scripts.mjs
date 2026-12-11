// Script bytecode and its tables in the cartridge image (tools only; the product reads
// only the call signatures of src/data/scripts.mjs, docs/READABLE-GAME.md, step 438).
import { romOffset } from '../src/data/rom-bytes.mjs';
import { BYTE_MASK, BYTE_BITS, WORD_BITS } from '../src/constants/bits.mjs';

export function placeScriptBytes(rom, present, layout, bundle) {
  const { tables, scriptAddresses, nativeAddresses } = layout;
  const put = (cpu, value) => {
    const o = romOffset(cpu);
    rom[o] = value;
    present[o] = 1;
  };
  bundle.scripts.forEach((s, id) => {
    const cpu = scriptAddresses[id];
    put(cpu, s.localBytes);
    put(cpu + 1, s.stackHeaderBytes);
    for (let i = 0; i < s.bytecode.length; i++) put(cpu + 2 + i, s.bytecode[i]);
    put(tables.scriptBanks + id, cpu >>> WORD_BITS);
    put(tables.scriptPointers + 2 * id, cpu & BYTE_MASK);
    put(tables.scriptPointers + 2 * id + 1, (cpu >>> BYTE_BITS) & BYTE_MASK);
    put(tables.scriptReturnBytes + id, s.returnBytes);
    put(tables.scriptArgumentBytes + id, s.argumentBytes);
  });
  bundle.nativeFunctions.forEach((n, id) => {
    const cpu = nativeAddresses[id];
    put(tables.nativePointers + 2 * id, cpu & BYTE_MASK);
    put(tables.nativePointers + 2 * id + 1, (cpu >>> BYTE_BITS) & BYTE_MASK);
    put(tables.nativeReturnBytes + id, n.returnBytes);
    put(tables.nativeArgumentWords + id, n.argumentWords);
  });
}
