// Words that run past a named field into the fields the original lays out after it.
// Some original searches and copies index a table past its end and so reach its
// neighbours; a segment list names those neighbours in their original order instead
// of computing addresses. Offsets are byte offsets from the start of the first field.
import { taskStop } from '../system/task-stop.mjs';
import { BYTE_BITS, BYTE_MASK } from '../constants/bits.mjs';

// A segment is [owner, schema, name]; its fields must be packed (stride = width).
const segmentBytes = ([, schema, name]) => {
  const { count, bytes, stride = bytes } = schema[name];
  if (stride !== bytes) throw new Error(`continued field ${name} is not packed`);
  return count * bytes;
};

function locate(segments, offset) {
  let at = offset;
  for (const segment of segments) {
    const length = segmentBytes(segment);
    if (at >= 0 && at < length) return { segment, at };
    at -= length;
  }
  return taskStop('continued_field_open', { name: segments[0][2], offset });
}

function readByte(wram, segments, offset) {
  const {
      segment: [owner, schema, name],
      at,
    } = locate(segments, offset),
    values = owner(wram)[name];
  if (schema[name].bytes === 1) return values[at];
  return (values[at >>> 1] >>> ((at & 1) * BYTE_BITS)) & BYTE_MASK;
}

function writeByte(wram, segments, offset, value) {
  const {
      segment: [owner, schema, name],
      at,
    } = locate(segments, offset),
    values = owner(wram)[name];
  if (schema[name].bytes === 1) {
    values[at] = value & BYTE_MASK;
    return;
  }
  const shift = (at & 1) * BYTE_BITS,
    word = at >>> 1;
  values[word] = (values[word] & ~(BYTE_MASK << shift)) | ((value & BYTE_MASK) << shift);
}

// A word descriptor at offset. Inside the first field it is that field's word.
export function continuedWord(wram, segments, offset) {
  const [owner, schema, name] = segments[0],
    index = offset / 2;
  if (
    schema[name].bytes === 2 &&
    Number.isInteger(index) &&
    index >= 0 &&
    index < schema[name].count
  )
    return {
      enumerable: true,
      get: () => owner(wram)[name][index],
      set(value) {
        owner(wram)[name][index] = value;
      },
    };
  if (!Number.isInteger(offset)) taskStop('continued_field_open', { name, offset });
  return {
    enumerable: true,
    get: () =>
      readByte(wram, segments, offset) | (readByte(wram, segments, offset + 1) << BYTE_BITS),
    set(value) {
      writeByte(wram, segments, offset, value);
      writeByte(wram, segments, offset + 1, value >>> BYTE_BITS);
    },
  };
}

// A byte descriptor at offset.
export function continuedByte(wram, segments, offset) {
  if (!Number.isInteger(offset)) taskStop('continued_field_open', { name: segments[0][2], offset });
  return {
    enumerable: true,
    get: () => readByte(wram, segments, offset),
    set(value) {
      writeByte(wram, segments, offset, value);
    },
  };
}
