// Owner schema fields with their work RAM base from the compatibility layout
// (src/state/state-layout.mjs), for tests and the diagnostic projection. Owner schemas
// carry only their shape since step 312; any other schema is returned unchanged.
import { STATE_OWNERS } from '../src/state/state-owners.mjs';
import { OBJECT_SCHEMA, OBJECT_PROJECTION_SCHEMA } from '../src/state/objects.mjs';
import { STATE_LAYOUT } from '../src/state/state-layout.mjs';

const layouts = new Map([
  [OBJECT_SCHEMA, STATE_LAYOUT.objects],
  [OBJECT_PROJECTION_SCHEMA, STATE_LAYOUT.objects],
  ...STATE_OWNERS.map(({ schema, layout }) => [schema, layout]),
]);
export function withBases(schema) {
  const layout = layouts.get(schema);
  if (!layout) return schema;
  return Object.fromEntries(
    Object.entries(schema).map(([name, field]) => [name, { ...field, base: layout[name] }]),
  );
}
