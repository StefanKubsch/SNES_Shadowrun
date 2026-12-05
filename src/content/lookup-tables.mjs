// Decoded table records, shared by content catalogues. Raw-ROM tools retain the
// original table reader; live packages never need it for these records.
import { readTables } from '../data/tables.mjs';

export const lookupTables = (mem) => mem.gameContent?.tables ?? readTables((at) => mem.read8(at));
