// The decompiler's projection from original state operands to named script fields.
// Product scripts contain only paths such as state.room.number and state.jake.magic.
import { SCRIPT_FIELDS } from '../src/state/script-fields.mjs';
import { SCRIPT_STATE_OWNERS } from '../src/state/scripts.mjs';

const fields = new Map(),
  HEX_RADIX = 16;
for (const [path, owner, field, index, bytes] of SCRIPT_FIELDS) {
  const [schema, , bases] = SCRIPT_STATE_OWNERS[owner],
    layout = schema[field],
    base = bases[field],
    address = base + index * (layout.stride ?? layout.bytes),
    key = `${address}:${bytes}`;
  if (index >= layout.count || bytes > layout.bytes || fields.has(key))
    throw new Error(`invalid script state field: ${path}`);
  fields.set(key, path);
}
export function scriptStateField(address, bytes) {
  const path = fields.get(`${address}:${bytes}`);
  if (!path)
    throw new Error(`unnamed script state field: ${address.toString(HEX_RADIX)} (${bytes})`);
  return `state.${path}`;
}

// Known colour-request writes become named platform operations. Unknown expressions
// keep their exact field assignment rather than guessing an effect meaning.
const SCREEN_REQUEST_WRITES = new Map([
  ['1', 'flash'],
  ['2', 'greyRamp'],
  ['4', 'redRamp'],
  ['(state.screen.colourRequest & 0xfffc) | 1', 'selectFlash'],
  ['state.screen.colourRequest & 0xfffc | 1', 'selectFlash'],
  ['(state.screen.colourRequest & 0xfffc) | 2', 'selectGreyRamp'],
  ['state.screen.colourRequest & 0xfffc | 2', 'selectGreyRamp'],
  ['state.screen.colourRequest | 0x8000', 'resetEffect'],
]);
export function scriptStateWrite(address, bytes, expression) {
  const field = scriptStateField(address, bytes),
    method = field === 'state.screen.colourRequest' && SCREEN_REQUEST_WRITES.get(expression);
  return method ? `state.screen.${method}();` : `${field} = ${expression};`;
}
