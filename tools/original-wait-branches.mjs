// The original polling loops behind the named waits of src/vm/frame-events.mjs (WAITS):
// for each name the back branches of the original and the condition under which each
// branches back (Z or N set or clear after the preceding read). The lag-free model
// delivers the NMI where that condition holds; tools/frame-events.test.mjs checks every
// branch against the ROM.
export const WAIT_BRANCHES = Object.freeze({
  counterWord: [[0x81b0a9, 'Z', true]], // B0A1: CMP 7E1C76 / BEQ B0A5
  counterByte: [[0x81eed1, 'Z', true]], // EEBB: CMP 7E1C76 / BEQ EECD (byte counter path)
  textMap: [[0x81acb2, 'Z', false]], // ACAF: LDA 01F8 / BNE
  textTileClear: [[0x81acc0, 'Z', false]], // ACBD: LDA 01F6 / BNE
  textBuffer: [[0x81acc6, 'Z', false]], // ACC3: LDA 01FA / BNE
  textReadback: [[0x81accc, 'Z', false]], // ACC9: LDA 01FC / BNE
  cutsceneFade: [[0x81cf4f, 'Z', false]], // CF4C: LDA 11A3 / BNE CF4C
  portraitRequest: [[0x80901f, 'N', false]], // 901C: LDA 0140 / BPL 901C
  jobLists: [
    [0x80ae0f, 'Z', false], // AE0C: LDA 1562 / BNE AE0C
    [0x80ae61, 'Z', false], // AE5E: LDA 1562 / BNE AE5E
  ],
  // The title's music beat polls: LDA 2142 / BNE.
  musicBeat: [
    [0x81d6bd, 'Z', false],
    [0x81d785, 'Z', false],
    [0x81d7a1, 'Z', false],
    [0x81d7ba, 'Z', false],
    [0x81d7fa, 'Z', false],
  ],
  // The start menu's music cues: LDA 2142 / CMP #2 or #3 / BNE.
  musicCue: [
    [0x81e1bb, 'Z', false],
    [0x81e515, 'Z', false],
  ],
});
