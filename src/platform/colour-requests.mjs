// Named script requests over the existing live colour-request word. Overwriting a
// request and selecting just its flash/grey bits are distinct source operations.
const FLASH = 1,
  GREY_RAMP = 2,
  RED_RAMP = 4,
  KEEP_OTHER_EFFECTS = 0xfffc,
  RESET = 0x8000;

// One shared prototype for script screen views; no methods or closures per script.
export const screenEffectRequests = Object.freeze({
  flash() {
    this.colourRequest = FLASH;
  },
  greyRamp() {
    this.colourRequest = GREY_RAMP;
  },
  redRamp() {
    this.colourRequest = RED_RAMP;
  },
  selectFlash() {
    this.colourRequest = (this.colourRequest & KEEP_OTHER_EFFECTS) | FLASH;
  },
  selectGreyRamp() {
    this.colourRequest = (this.colourRequest & KEEP_OTHER_EFFECTS) | GREY_RAMP;
  },
  resetEffect() {
    this.colourRequest = this.colourRequest | RESET;
  },
});
