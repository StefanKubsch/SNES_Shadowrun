// Live cold start (user decision 2026-10-30, docs/STRATEGY.md): the
// native owner begins at reset 00:E382 and runs from the start with
// lag-free frames (src/vm/frame-events.mjs), live pad, native APU and PPU.
// The host can also supply a checked slot to enter directly after initialization.
//
// Power-on state as in the original comparison (Mesen AllZeros, tools/mesen.mjs):
// WRAM zero, registers as after reset (E=1, P=34, S=01FF). On the hardware
// the WRAM content at power-on is not defined; the boot does not clear it
// completely, and different content changes Jake's posture from the morgue
// onwards (assumption, reversible). SRAM is the saved game (8 KiB or empty).
import { detachObjectStorage } from '../state/objects.mjs';
import { detachStateOwners } from '../state/state-owners.mjs';
import { VmMemory, VmFault, SRAM_SIZE, SRAM_SIZE_FOUR_SLOTS, WRAM_SIZE } from '../vm/memory.mjs';
import { installPortExtension } from '../data/port-extension.mjs';
import { installLanguage, ENGLISH } from '../data/language.mjs';
import { restoreDefaultSettings } from '../frontend/settings.mjs';
import { GameLoop } from '../script/game-loop.mjs';
import { nativeOpcodeTargets } from '../data/native-opcode-targets.mjs';
import { nativeTarget } from '../script/native-targets.mjs';
import { renderFrame } from './frame-renderer.mjs';
import { PictureVideo } from './picture-video.mjs';
import { DeviceAccess } from '../vm/device-access.mjs';
import { LagFreeFrames } from '../vm/frame-events.mjs';
import { LiveDevices } from '../platform/devices.mjs';
import { Sequencer } from '../audio/sequencer.mjs';
import { videoStandard } from '../constants/video-standard.mjs';
import { gameplaySettings, ORIGINAL_GAMEPLAY } from '../game/bugfixes.mjs';
import { serviceTextWait } from '../game/instant-text.mjs';
import { PointerControl } from '../game/pointer.mjs';
import { runFrameJobs } from '../system/live-frame-jobs.mjs';
// Player control 80:E014 runs every frame while the player steers freely.
const PLAYER_CONTROL = 0x80e014;
// Default work budget of one step (src/script/game-loop.mjs).
const STEP_BUDGET = 4096;
const need = (ok, reason) => {
  if (!ok) throw new VmFault(reason);
};
// Target choice with the glove (proof/replay/native-glove-target.mjs, special-natives.mjs).
const CHOOSING = new Set([0x809bc6, 0x809bb9, 0x809bd3, 0x809c33, 0x808d0b]);
// The plain game loop over the JS scheduler.
const gameLoop = (game, startSlot) =>
  new GameLoop(game.vm, {
    devices: game.devices,
    admitted: nativeOpcodeTargets,
    implementation: nativeTarget,
    startSlot,
  });
// Equal typed arrays of the same type, compared word by word where they allow it.
function sameArray(a, b) {
  if (a.length !== b.length) return false;
  const words = (a.byteOffset | b.byteOffset | a.byteLength) % 4 === 0,
    x = words ? new Uint32Array(a.buffer, a.byteOffset, a.byteLength / 4) : a,
    y = words ? new Uint32Array(b.buffer, b.byteOffset, b.byteLength / 4) : b;
  for (let n = 0; n < x.length; n++) if (x[n] !== y[n]) return false;
  return true;
}
// The VRAM's place among the kept picture inputs.
const VRAM_INPUT = 1;
// A copy of a typed array, in the given one when it has the same type and length.
const keepCopy = (copy, a) =>
  copy?.constructor === a.constructor && copy.length === a.length ? (copy.set(a), copy) : a.slice();
export class LiveGame {
  // pad(k) returns the held buttons for NMI k; input(k), when given, returns the
  // platform's neutral input for NMI k instead (held buttons and pointer,
  // src/game/pointer.mjs), which the game's pointer control turns into held buttons.
  // onFrame({nmi,pixels,changed}) receives the picture at NMI entry (only from the first write to 2100; before that the picture
  // is not defined), changed if drawn since the last frame; a new copy, or with
  // sharedPictures the kept picture itself. counter replaces the H/V counter bytes.
  // cartridge: the data package {rom, textEdits, gameContent} (src/data/cartridge.mjs); rom
  // is the byte lookup VmMemory reads (src/vm/memory.mjs).
  // The game runs the plain game loop (src/script/game-loop.mjs) and draws through the
  // register-free picture back end (src/video/picture-video.mjs, docs/FRAME-DESCRIPTION.md).
  constructor(
    cartridge,
    {
      pad = () => 0,
      input = null,
      onFrame = null,
      // Called at every picture (NMI entry) before its audio time passes.
      onPicture = null,
      // Like onFrame, for a picture period of audio time without an NMI (frame-events.mjs).
      onIdlePicture = null,
      counter,
      sram = null,
      startSlot = null,
      standaloneMenus = false,
      gameplay = ORIGINAL_GAMEPLAY,
      languages = {},
      language = ENGLISH,
      sound = new Sequencer(cartridge.gameContent?.soundSets ?? []),
      video = 'pal',
      sharedPictures = false,
    } = {},
  ) {
    need(
      sram === null ||
        (sram instanceof Uint8Array && [SRAM_SIZE, SRAM_SIZE_FOUR_SLOTS].includes(sram.length)),
      'live_sram_required',
    );
    const settings = gameplaySettings(gameplay);
    // Four-slot option (docs/SAVING.md): 16 KiB SRAM, slots 3/4 behind the
    // original 8 KiB (empty slots fail their checksum and stay disabled);
    // without it the game sees only the original 8 KiB.
    const size = settings.fourSaveSlots ? SRAM_SIZE_FOUR_SLOTS : SRAM_SIZE,
      cart = new Uint8Array(size);
    if (sram) cart.set(sram.subarray(0, size));
    this.memory = new VmMemory(cartridge.rom, new Uint8Array(WRAM_SIZE), cart);
    // Host volume and bindings take over when the original options are hidden.
    if (standaloneMenus) restoreDefaultSettings(this.memory);
    detachObjectStorage(this.memory.wram);
    detachStateOwners(this.memory.wram);
    this.memory.textEdits = cartridge.textEdits ?? null;
    this.memory.gameContent = cartridge.gameContent ?? null;
    if (settings.fourSaveSlots) installPortExtension(this.memory);
    // Text language (src/data/language.mjs): languages maps a code to buildLanguage's result.
    this.languages = languages;
    this.setLanguage(language);
    // Game settings exposed through the live accessors (a.vm).
    this.vm = { mem: this.memory, gameplay: settings, startMenuCredits: true, standaloneMenus };
    this.gameplay = settings;
    this.sound = sound;
    // The register-free picture state of live play; it is also the device bus.
    const picture = (this.picture = new PictureVideo(this.memory));
    let framed = 0; // pictures drawn up to the last frame
    this.bus = picture;
    // The pointer control (src/game/pointer.mjs) owns the glove following and the
    // pointer's button meanings.
    const pointer = (this.pointer = new PointerControl(this));
    const frames = (this.frames = new LagFreeFrames({
      pad: input ? (k) => pointer.pad(k, input(k)) : pad,
      sound: this.sound,
      // The screen shows the current picture state (forced blank while loading).
      onIdle: onIdlePicture
        ? () => {
            if (!picture.displaySet) return onIdlePicture({ pixels: null, changed: false });
            const pixels = this.#draw(),
              changed = framed !== (framed = this.#kept.draws);
            onIdlePicture({ pixels: sharedPictures ? pixels : pixels.slice(), changed });
          }
        : null,
      onNmi: (nmi) => {
        onPicture?.(nmi);
        if (!onFrame || !picture.displaySet) return;
        const pixels = this.#draw(),
          changed = framed !== (framed = this.#kept.draws);
        onFrame({ nmi, pixels: sharedPictures ? pixels : pixels.slice(), changed }, picture);
      },
    }));
    this.setVideoStandard(video);
    // Instant text (docs/INSTANT-TEXT.md): text waits run the transfer at once.
    if (settings.instantText)
      frames.textWait = (h, events, wait) => serviceTextWait(frames, h, events, wait);
    this.devices = new LiveDevices(frames, {
      bus: this.bus,
      sound: this.sound,
      frameJobs: runFrameJobs,
      ...(counter ? { counter } : {}),
    });
    this.loop = gameLoop(this, startSlot);
    // controlNmi: number of NMIs at the last call of the player control 80:E014
    // (runs every frame while the player steers freely; src/game/pointer.mjs).
    // choosing: a target choice with the glove (9BC6 and relatives, special natives
    // D8 and so on) has begun and E014 has not run since; otherwise an open hand
    // without player control is an action list (99EB) and thus a menu.
    this.controlNmi = -1;
    this.choosing = false;
    this.loop.onNative = (target) => {
      if (target === PLAYER_CONTROL) {
        this.controlNmi = frames.nmis;
        this.choosing = false;
      } else if (CHOOSING.has(target)) this.choosing = true;
    };
    // The picture back end's CPU register writes (the scene default) reach the devices
    // as the hardware port's do. dataOutsideBlank counts the VRAM, CGRAM and OAM data
    // bytes written outside VBlank and forced blank (the tests require zero).
    const access = new DeviceAccess(this.vm);
    access.devices = this.devices;
    picture.system = (address, value, width) => access.busWrite(address, value, width);
    this.dataOutsideBlank = 0;
    picture.onData = () => {
      if (!frames.inNmi && !(picture.displaySet && picture.blank)) this.dataOutsideBlank++;
    };
  }
  // Video memory: vram, cgram (bytes) and oam.
  get screen() {
    return this.picture;
  }
  // The current picture as RGBA pixels (as onFrame receives it), or null before the
  // first display write.
  render() {
    return this.picture.displaySet ? this.#draw().slice() : null;
  }
  // An unchanged picture is kept, not drawn again. Without H-DMA the renderer reads
  // only the scalar settings, video memories and sprites (the golden picture key);
  // H-DMA also reads work RAM tables, so those pictures are always drawn. The kept
  // picture and input copies are overwritten in place. The kept VRAM copy (input 1)
  // stays current while no VRAM byte is written, so it is compared and copied only
  // after writes.
  #kept = { inputs: null, pixels: undefined, vramWrites: -1, draws: 0 };
  #draw() {
    const p = this.picture,
      kept = this.#kept,
      inputs = p.hdma ? null : [p.settings(), p.vram, p.palette, ...Object.values(p.sprites)],
      vramKept = !!kept.inputs && p.vramWrites === kept.vramWrites,
      same = (a, i) => (i === VRAM_INPUT && vramKept) || sameArray(a, inputs[i]);
    if (inputs) kept.vramWrites = p.vramWrites;
    if (inputs && kept.inputs?.every(same)) return kept.pixels;
    kept.pixels = renderFrame(p.describe(), kept.pixels);
    kept.draws++;
    kept.inputs = inputs?.map((a, i) =>
      i === VRAM_INPUT && vramKept ? kept.inputs[i] : keepCopy(kept.inputs?.[i], a),
    );
    return kept.pixels;
  }
  get nmis() {
    return this.frames.nmis;
  }
  // The task API of the game's script tasks (src/script/task-api.mjs).
  get tasks() {
    return this.loop.tasks;
  }
  // Switches the text language; it applies from the next decoded text.
  setLanguage(code) {
    const language = code === ENGLISH ? null : this.languages[code];
    need(language !== undefined, 'language_data_required');
    installLanguage(this.memory, language);
    this.language = code;
  }
  // The 50/60 Hz switch (src/constants/video-standard.mjs): the PPU's PAL flag and
  // the audio time per picture; it applies from the next picture.
  setVideoStandard(id) {
    const standard = videoStandard(id);
    this.frames.pal = standard.pal;
    this.sound.samplesPerFrame = standard.samplesPerPicture;
    this.videoStandard = standard.id;
  }
  // Runs the game for up to `budget` work units; returns the NMI count.
  step({ budget = STEP_BUDGET } = {}) {
    this.loop.step(budget);
    return this.frames.nmis;
  }
}
