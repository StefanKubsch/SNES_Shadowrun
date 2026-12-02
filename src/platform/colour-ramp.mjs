// The colour ramp of the fixed-colour effects: one level byte per phase in bank 80.
// A phase is at most 1FF; the table is a phase 5 presentation contract.
const COLOUR_RAMP = 0x80d3d1;

export const colourRampLevel = (mem, phase) => mem.read8(COLOUR_RAMP + phase);
