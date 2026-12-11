// Fixed-colour phases use loaded numeric content; drawing remains presentation.
import { tableByte } from '../data/named-tables.mjs';
export const colourRampLevel = (mem, phase) => tableByte(mem, 'color_ramp', phase);
