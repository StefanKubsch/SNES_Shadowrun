// Named buffers at long addresses: the screen buffers that a front end scene or the
// Matrix fills and the transfers send (presentation, phase 5). Code reads and writes a
// buffer by name and offset; an offset may run on past its buffer, as the original's
// indexed accesses do, and a word's second byte follows across a bank end. The
// transfers take a buffer's long address from address().
import { BYTE_BITS, BYTE_MASK, LONG_MASK } from '../constants/bits.mjs';
import { taskStop } from '../system/task-stop.mjs';

export function namedBuffers(bases) {
  const address = (name, offset = 0) => {
    const base = bases[name];
    if (base === undefined) taskStop('state_index_open', { name });
    return (base + offset) & LONG_MASK;
  };
  const views = new WeakMap();
  function buffer(mem, name) {
    let named = views.get(mem);
    if (!named) views.set(mem, (named = {}));
    if (named[name]) return named[name];
    address(name);
    const byte = (offset) => mem.read8(address(name, offset)),
      setByte = (offset, value) => mem.write8(address(name, offset), value & BYTE_MASK);
    return (named[name] = Object.freeze({
      byte,
      setByte,
      word: (offset) => byte(offset) | (byte(offset + 1) << BYTE_BITS),
      setWord(offset, value) {
        setByte(offset, value);
        setByte(offset + 1, value >>> BYTE_BITS);
      },
    }));
  }
  return Object.freeze({ address, buffer });
}
