// Preserve each subsystem's index diagnostic without per-table closures.
import { taskStop } from '../system/task-stop.mjs';
export function tableAt(table, index) {
  const value = table.values[index];
  if (value === undefined) taskStop(table.frontier, { table: table.name, index });
  return value;
}
