// The picture output and the menu of the standalone host.
//
// Picture: the unchanged CRT filter (src/crt/crt.mjs) on the WebGL 2 subset of
// js/webgl2.mjs, set up as the page does (start.mjs): PAL source, Sony PVM-20M2E
// monitor, the tube on by default with the page's preset. The monitor bezel of the
// page (src/browser/bezel.mjs, fitBezel) frames the tube while both are on; the chosen
// H.SIZE and V.SIZE then apply up to its opening. Without the bezel the tube shows the
// largest picture, as the page does (showCrt). The host draws the canvas, the opening
// and the artwork from the boxes of layout() (host.setFrame).
//
// Start screen (js/start-screen.mjs): the page's start screen in the game's pixel style,
// through the tube before the game's first picture; the session starts when Start is
// chosen (main.mjs, command begin).
//
// Menu (user decisions 2026-12-17): outside the game picture at window resolution in
// the game's pixel style (js/menu.mjs); Esc, the gamepad's Home or Select+Start open
// it; the first version holds the video and audio settings. Texts come from the
// page where it has them (ui-language.mjs, audio-settings.mjs). Settings are kept in
// settings.json beside the save (host.readSettings).
import { createCrt } from '../../src/crt/crt.mjs';
import { CONTROL_LIMITS, DEFAULT_CONTROLS, normalizeControls } from '../../src/crt/controls.mjs';
import { SNES_PAL_RGB, SNES_PAL_RGB_60, SONY_PVM_20M2E } from '../../src/crt/profiles.mjs';
import { NTSC, PAL } from '../../src/constants/video-standard.mjs';
import { FramePacer, detectedStandard } from '../../src/browser/frame-pacing.mjs';
import { controlInputLabel, menuText } from '../../src/browser/ui-language.mjs';
import { CHEAT_COPY } from '../../src/browser/cheats.mjs';
import {
  BINDABLE,
  DEFAULT_BINDINGS,
  PAD_BIT,
  bind,
  parseBindings,
} from '../../src/browser/controls.mjs';
import { CONTROL_ACTIONS, resolveControlText } from '../../src/browser/control-help.mjs';
import {
  MANUAL_ARTICLES,
  MANUAL_CHAPTERS,
  MANUAL_COPY,
  MANUAL_EQUIPMENT,
  MANUAL_SPELLS,
} from '../../src/browser/manual-data.mjs';
import { AUDIO_COPY } from '../../src/browser/audio-settings.mjs';
import { storedGameplay } from '../../src/game/bugfixes.mjs';
import { CHEAT } from '../../src/game/cheat-settings.mjs';
import { ENGLISH, GERMAN, LANGUAGES } from '../../src/data/language.mjs';
import { BEZEL_ASPECT, BEZEL_OPENING, bezelImageBox, fitBezel } from '../../src/browser/bezel.mjs';
import { AUDIO_PROFILES, DEFAULT_AUDIO_PROFILE } from '../../src/browser/audio-profiles.mjs';
import {
  VOLUME_CONTROLS,
  VOLUME_MIN_DB,
  volumeDb,
  volumeGains,
  volumeText,
} from '../../src/browser/audio-volume.mjs';
import { createCanvas, resizeCanvas } from './webgl2.mjs';
import { loadPixelFont } from './pixel-font.mjs';
import { BRIGHT, MUTED, Menu, wrap } from './menu.mjs';
import { createSaveMenu } from './save-menu.mjs';
import { StartScreen } from './start-screen.mjs';

const host = globalThis.__host;

// Preset of start.mjs: V.SIZE 110 % narrows the PAL borders above and below.
const PRESET_VERTICAL_SIZE = 1.1;
const SIZE_CONTROLS = ['horizontalSize', 'verticalSize'];
// The tube's render resolution (settings.crt.resolution): dynamic (default) renders at
// the box's full size while the GPU keeps up and steps down while refreshes are missed;
// lines1080 renders at most TUBE_LINES lines (the CRT filter's documented reference,
// docs/CRT-FILTER.md: 1080p); full always renders at the box's size. A lower render
// size is scaled to the box when shown.
const TUBE_LINES = 1080;
const RESOLUTIONS = ['dynamic', 'lines1080', 'full'];
const RESOLUTION_TEXT = { dynamic: 'tubeDynamic', lines1080: 'tubeLines', full: 'tubeFull' };
// Dynamic resolution (user decision 2026-12-17, instead of forcing the GPU's power
// state), by the CRT filter's measured GPU time per picture (main.rs timer query),
// smoothed by SMOOTH: above BUDGET of a refresh the render size shrinks so that the
// time comes to TARGET of the budget (the time follows the pixel count, the square of
// the scale), at most to MIN_SCALE; below RELAX of a refresh for RECOVER_MS it grows
// by STEP. Missed refreshes were no measure: they also come from the game and the
// display, and the scale fell to its minimum without need.
const DYNAMIC = {
  BUDGET: 0.6,
  TARGET: 0.8,
  RELAX: 0.35,
  STEP: 1 / 0.85,
  MIN_SCALE: 0.5,
  RECOVER_MS: 5000,
  SMOOTH: 0.2,
};
// The stored controls with their defaults (the page's CRT_DEFAULTS, without the
// controls the page has no slider for).
const CRT_DEFAULTS = {
  brightness: DEFAULT_CONTROLS.brightness,
  contrast: DEFAULT_CONTROLS.contrast,
  horizontalSize: DEFAULT_CONTROLS.horizontalSize,
  verticalSize: PRESET_VERTICAL_SIZE,
};
// Menu steps: brightness and contrast in the page's slider units (per mille of the
// bias, percent of the gain), shown as the page shows them.
const BRIGHTNESS_STEP = 0.005,
  CONTRAST_STEP = 0.05,
  SIZE_STEP = 0.005,
  PERMILLE = 1000,
  PERCENT = 100;
// Window sizes: whole multiples of a 4:3 base that fit the usable display area.
const WINDOW_BASE = [320, 240];
const VIDEO_CHOICES = ['auto', 'pal', 'ntsc'];
const PROFILE_IDS = Object.keys(AUDIO_PROFILES);

// Texts the page has no counterpart for.
const OWN_TEXT = {
  en: {
    menu: 'Options',
    video: 'Video',
    audio: 'Audio',
    quit: 'Quit game',
    display: 'Display',
    window: 'Window',
    windowSize: 'Window size',
    windowAuto: 'automatic ({size})',
    tubeResolution: 'Tube resolution',
    tubeDynamic: 'dynamic',
    tubeLines: 'up to 1080 lines',
    tubeFull: 'full (fixed)',
    profile: 'Audio profile',
    hint: 'Enter: choose   Esc: back',
    position: 'Lines {from}-{to} of {all}   Esc: back',
    start: 'Start game',
    game: 'Game',
    fourSaveSlotsHelp: 'Saving and loading offer four slots instead of the original two.',
    gameLocked: 'Fixed for this game. Quit and restart the program to change it.',
    loading: 'Loading ...',
  },
  de: {
    menu: 'Optionen',
    video: 'Video',
    audio: 'Audio',
    quit: 'Spiel beenden',
    display: 'Anzeige',
    window: 'Fenster',
    windowSize: 'Fenstergröße',
    windowAuto: 'automatisch ({size})',
    tubeResolution: 'Röhrenbild-Auflösung',
    tubeDynamic: 'dynamisch',
    tubeLines: 'bis 1080 Zeilen',
    tubeFull: 'voll (fest)',
    profile: 'Audioprofil',
    hint: 'Enter: wählen   Esc: zurück',
    position: 'Zeilen {from}-{to} von {all}   Esc: zurück',
    start: 'Spiel starten',
    game: 'Spiel',
    fourSaveSlotsHelp: 'Speichern und Laden bieten vier statt der ursprünglichen zwei Plätze.',
    gameLocked: 'Für dieses Spiel festgelegt. Zum Ändern das Programm beenden und neu starten.',
    loading: 'Lade ...',
  },
};
// The language of the game's texts and of the menu (settings.language, by default the
// system's): set after the settings load, switched in the options.
let language = 'en';
const own = (key) => OWN_TEXT[language][key];
const page = (key, values) => menuText(language, key, values);
const audioCopy = () => AUDIO_COPY[language];
// A page phrase "Label: value" split for the menu's columns.
const split = (phrase) => {
  const at = phrase.indexOf(': ');
  return at < 0 ? [phrase, ''] : [phrase.slice(0, at), phrase.slice(at + 2)];
};
const state = (on) => page(on ? 'on' : 'off');

// Settings -------------------------------------------------------------------------

// Key and mouse bindings in the page's model (controls.mjs). The page's defaults,
// except that Back is Backspace: Esc opens this menu. Esc, P, F9 and F11 belong to the
// host and cannot be bound.
const DEFAULT_STANDALONE_BINDINGS = { ...DEFAULT_BINDINGS, Back: ['code:Backspace'] };
const HOST_KEYS = new Set(['code:Escape', 'code:KeyP', 'key:p', 'code:F9', 'code:F11']);
function loadBindings(stored) {
  const parsed = parseBindings(JSON.stringify({ ...DEFAULT_STANDALONE_BINDINGS, ...stored }));
  for (const name of BINDABLE) parsed[name] = parsed[name].filter((input) => !HOST_KEYS.has(input));
  return parsed;
}

function loadSettings() {
  let stored = {};
  try {
    stored = JSON.parse(host.readSettings() ?? '{}') ?? {};
  } catch {
    // A damaged file falls back to the defaults below.
  }
  const crt = stored.crt ?? {},
    audio = stored.audio ?? {},
    window = stored.window ?? {};
  return {
    crt: {
      enabled: crt.enabled !== false,
      bezel: crt.bezel !== false,
      resolution: RESOLUTIONS.includes(crt.resolution) ? crt.resolution : 'dynamic',
      ...Object.fromEntries(
        Object.entries(CRT_DEFAULTS).map(([name, value]) => [
          name,
          Number.isFinite(crt[name]) ? crt[name] : value,
        ]),
      ),
    },
    video: VIDEO_CHOICES.includes(stored.video) ? stored.video : 'auto',
    window: {
      fullscreen: window.fullscreen === true,
      scale: Number.isInteger(window.scale) ? window.scale : 'auto',
    },
    audio: {
      levels: Object.fromEntries(
        Object.keys(VOLUME_CONTROLS).map((name) => [name, volumeDb(name, audio.levels?.[name])]),
      ),
      analog: audio.analog !== false,
      profile: PROFILE_IDS.includes(audio.profile) ? audio.profile : DEFAULT_AUDIO_PROFILE,
    },
    bindings: loadBindings(stored.bindings),
    language: LANGUAGES.includes(stored.language)
      ? stored.language
      : host.locale() === GERMAN
        ? GERMAN
        : ENGLISH,
    // The page's gameplay choices (start.mjs, bugfixes.mjs) with its defaults.
    gameplay: storedGameplay(JSON.stringify(stored.gameplay ?? null)),
  };
}
const settings = loadSettings();
language = settings.language;
const save = () => host.writeSettings(JSON.stringify(settings, null, 2));

// Picture --------------------------------------------------------------------------

const [refreshHz, usableWidth, usableHeight, , displayHeight = usableHeight] = host.windowInfo();
const detectedVideo =
  refreshHz > 0 ? detectedStandard(1000 / refreshHz, NTSC.pictureMs, PAL.pictureMs) : 'ntsc';
const effectiveVideo = () => (settings.video === 'auto' ? detectedVideo : settings.video);
const sourceFor = (id) => (id === 'ntsc' ? SNES_PAL_RGB_60 : SNES_PAL_RGB);

const canvas = createCanvas();
const crt = createCrt(canvas, {
  source: sourceFor(effectiveVideo()),
  reference: SNES_PAL_RGB,
  monitor: SONY_PVM_20M2E,
  enabled: settings.crt.enabled,
  controls: normalizeControls({
    ...DEFAULT_CONTROLS,
    brightness: settings.crt.brightness,
    contrast: settings.crt.contrast,
    horizontalSize: settings.crt.horizontalSize,
    verticalSize: settings.crt.verticalSize,
  }),
});

// The bezel artwork's size from the host, or null without it.
const artwork = host.bezelSize();
const bezelShown = () => artwork !== null && crt.enabled && settings.crt.bezel;
// Largest H.SIZE/V.SIZE inside the bezel opening while it is shown, else null.
const openingLimits = () => (bezelShown() ? fitBezel(crt.layout).limits : null);
// The range of a size control: the tube's limits, up to the opening.
function sizeRange(name) {
  const [low, high] = crt.limits[name];
  return [low, Math.min(high, openingLimits()?.[name] ?? Infinity)];
}

// start.mjs showCrt: with the bezel shown the chosen sizes apply up to its opening;
// without it the tube takes the largest sizes. The stored choice stays unchanged.
function showCrt() {
  const largest = crt.enabled && !bezelShown(),
    sizes = {};
  for (const name of SIZE_CONTROLS) {
    const size = largest ? crt.limits[name][1] : Math.min(settings.crt[name], sizeRange(name)[1]);
    if (crt.controls[name] !== size) sizes[name] = size;
  }
  if (Object.keys(sizes).length) crt.setControls(sizes);
}
showCrt();

function setCrtEnabled(enabled) {
  crt.setEnabled(enabled);
  frame = '';
  showCrt();
  start.refresh();
  settings.crt.enabled = crt.enabled;
  save();
}
function setBezel(enabled) {
  settings.crt.bezel = enabled;
  showCrt();
  save();
}
// A control after one step: brightness and contrast within the tube's limits, the
// sizes within the opening.
function stepped(name, step) {
  if (SIZE_CONTROLS.includes(name)) {
    const [low, high] = sizeRange(name);
    const value = Math.round((crt.controls[name] + step) * PERMILLE) / PERMILLE;
    return Math.min(high, Math.max(low, value));
  }
  const value = normalizeControls(
    { ...crt.controls, [name]: crt.controls[name] + step },
    crt.limits,
  )[name];
  return Math.round(value * PERMILLE) / PERMILLE;
}
// The stored choice follows the applied value.
function adjustControl(name, step) {
  crt.setControls({ [name]: stepped(name, step) });
  settings.crt[name] = crt.controls[name];
  save();
}
// The page's "Restore defaults" of the CRT controls.
function resetControls() {
  Object.assign(settings.crt, CRT_DEFAULTS);
  crt.setControls(CRT_DEFAULTS);
  showCrt();
  save();
}

// Window layout ------------------------------------------------------------------

// The boxes the host draws (host.setFrame), as last sent.
let frame = '';
const round = (box) => box.map(Math.round);
// The canvas box without the bezel: the output's aspect, as large as fits, centred.
function plainBox(width, height) {
  const aspect = crt.layout.aspect > 0 ? crt.layout.aspect : 4 / 3;
  let w = width,
    h = Math.round(w / aspect);
  if (h > height) {
    h = height;
    w = Math.round(h * aspect);
  }
  return [
    Math.floor((width - w) / 2),
    Math.floor((height - h) / 2),
    Math.max(w, 1),
    Math.max(h, 1),
  ];
}
// The page's #monitor with the bezel: the front fills the window height (or width),
// centred; the canvas, its clip at the opening and the artwork sit in the front's
// fractions (bezel.mjs).
function bezelBoxes(width, height) {
  const frontWidth = Math.min(width, height * BEZEL_ASPECT),
    frontHeight = frontWidth / BEZEL_ASPECT,
    left = (width - frontWidth) / 2,
    top = (height - frontHeight) / 2;
  const place = (box) => [
    left + box.x * frontWidth,
    top + box.y * frontHeight,
    box.width * frontWidth,
    box.height * frontHeight,
  ];
  const fit = fitBezel(crt.layout);
  const canvasWidth = Math.max(Math.round(fit.canvas.width * frontWidth), 1);
  return [
    [
      ...round(place(fit.canvas).slice(0, 2)),
      canvasWidth,
      Math.max(Math.round(canvasWidth / crt.layout.aspect), 1),
    ],
    round(place(BEZEL_OPENING)),
    round([left, top, frontWidth, frontHeight]),
    round(place(bezelImageBox(...artwork))),
  ];
}
// Lays the picture out in a window of the given size in pixels; 1 if it changed.
function layout(width, height) {
  const boxes = bezelShown()
    ? bezelBoxes(width, height)
    : [plainBox(width, height), [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
  const key = boxes.join();
  if (key === frame) return 0;
  frame = key;
  host.setFrame(...boxes.flat());
  const [left, top, w, h] = boxes[0];
  // The tube renders at most TUBE_LINES lines and is scaled to its box (user,
  // 2026-12-17: low system load; 4K full screen kept the GPU in its lowest power state
  // too busy). Plain pixels keep the box's size.
  const scale = !crt.enabled
    ? 1
    : settings.crt.resolution === 'lines1080'
      ? Math.min(1, TUBE_LINES / h)
      : settings.crt.resolution === 'dynamic'
        ? dynamic.scale
        : 1;
  const [renderWidth, renderHeight] = [Math.round(w * scale), Math.round(h * scale)];
  if (
    renderWidth !== canvas.box.renderWidth ||
    renderHeight !== canvas.box.renderHeight ||
    left !== canvas.box.left ||
    top !== canvas.box.top ||
    w !== canvas.box.width ||
    h !== canvas.box.height
  ) {
    resizeCanvas(canvas, left, top, w, h, renderWidth, renderHeight);
    Object.assign(canvas.box, { renderWidth, renderHeight });
  }
  return 1;
}
// Whether a window pixel lies inside the visible picture (the opening with the bezel).
function inPicture(x, y) {
  if (!bezelShown()) return true;
  const [left, top, width, height] = frame.split(',').slice(4, 8).map(Number);
  return x >= left && y >= top && x < left + width && y < top + height;
}

// Dynamic tube resolution from the GPU time of the last picture in ms.
const dynamic = { scale: 1, average: null, calm: null };
function setDynamicScale(scale) {
  dynamic.scale = scale;
  dynamic.average = dynamic.calm = null;
  frame = '';
  if (pacingLog)
    host.log(`${(host.now() / 1000).toFixed(1)} s: tube render scale ${scale.toFixed(2)}`);
}
function gpuTime(ms) {
  if (settings.crt.resolution !== 'dynamic' || !crt.enabled) return;
  dynamic.average =
    dynamic.average === null ? ms : dynamic.average + DYNAMIC.SMOOTH * (ms - dynamic.average);
  const period = pacer.periodMs ?? pictureMs(effectiveVideo()),
    budget = DYNAMIC.BUDGET * period;
  if (dynamic.average > budget) {
    const scale = Math.max(
      DYNAMIC.MIN_SCALE,
      dynamic.scale * Math.sqrt((DYNAMIC.TARGET * budget) / dynamic.average),
    );
    if (scale < dynamic.scale) setDynamicScale(scale);
  } else if (dynamic.average < DYNAMIC.RELAX * period && dynamic.scale < 1) {
    const now = host.now();
    dynamic.calm ??= now;
    if (now - dynamic.calm >= DYNAMIC.RECOVER_MS)
      setDynamicScale(Math.min(1, dynamic.scale * DYNAMIC.STEP));
  } else dynamic.calm = null;
}

// Picture pacing as on the page (start.mjs tick, frame-pacing.mjs): resynchronise when
// more than MAX_FRAMES_BEHIND pictures are due or none is ready, and take at most
// MAX_FRAMES_PER_TICK per refresh. The worklet's rate control follows the display
// while the pacer is locked to it.
const MAX_FRAMES_BEHIND = 8,
  MAX_FRAMES_PER_TICK = 4;
const pictureMs = (video) => (video === 'pal' ? PAL : NTSC).pictureMs;
const pacer = new FramePacer(pictureMs(effectiveVideo()));
const pacing = { resync: true, frameMs: null, lock: -1 };
// SHADOWRUN_DISPLAY_LOG: refreshes with 0, 1 and more new pictures, every five seconds.
const pacingLog = host.displayLog()
  ? { counts: [0, 0, 0], since: null, stalls: 0, resets: 0 }
  : null;
function logPacing(now, taken) {
  pacingLog.counts[Math.min(taken, 2)]++;
  pacingLog.since ??= now;
  if (now - pacingLog.since < 5000) return;
  const [none, one, more] = pacingLog.counts;
  host.log(
    `${(now / 1000).toFixed(1)} s pacing: lock ${pacer.multiple}, refresh ${pacer.refreshHz?.toFixed(3)} Hz, refreshes with 0/1/2+ pictures ${none}/${one}/${more}, stalls ${pacingLog.stalls}, resets ${pacingLog.resets}, tube gpu ${dynamic.average?.toFixed(1) ?? '-'} ms at scale ${dynamic.scale.toFixed(2)}`,
  );
  pacingLog.counts = [0, 0, 0];
  pacingLog.stalls = pacingLog.resets = 0;
  pacingLog.since = now;
}
// Pictures to take at this refresh (now in ms, pictures shown, pictures ready).
function pace(now, shown, ready) {
  if (pacing.frameMs !== null) {
    pacer.setFrameMs(pacing.frameMs, now, shown);
    pacing.frameMs = null;
  } else if (pacing.resync) pacer.reset(now, shown);
  pacing.resync = false;
  let due = pacer.due(now, shown);
  if (pacer.multiple !== pacing.lock) {
    pacing.lock = pacer.multiple;
    audioCommand({ command: 'rate-control', enabled: pacing.lock > 0 });
  }
  if (pacingLog && due > 0 && !ready) pacingLog.stalls++;
  if (pacingLog && due > MAX_FRAMES_BEHIND) pacingLog.resets++;
  if (due > MAX_FRAMES_BEHIND || (!ready && due > 0)) {
    pacer.reset(now, shown);
    due = 0;
  }
  const taken = Math.max(0, Math.min(due, ready, MAX_FRAMES_PER_TICK));
  if (pacingLog) logPacing(now, taken);
  return taken;
}

// The game, the CRT raster and the picture pacing follow the effective standard.
function applyVideo() {
  const video = effectiveVideo();
  pacing.frameMs = pictureMs(video);
  crt.setSource(sourceFor(video));
  showCrt();
  start.refresh();
  host.gameCommand(JSON.stringify({ command: 'video', video }));
}

// Bindings -------------------------------------------------------------------------

// Back is no pad button; input.rs marks it with this bit (BACK_HELD).
const BACK_BIT = 1 << 18;
// The bindings for input.rs: "input=bits" lines.
function applyBindings() {
  const lines = [];
  for (const name of BINDABLE)
    for (const input of settings.bindings[name])
      lines.push(`${input}=${name === 'Back' ? BACK_BIT : PAD_BIT[name]}`);
  host.setBindings(lines.join('\n'));
}
// The function waiting for a new input on the controls page, or null.
let capturing = null;
// The game font has no arrow glyphs; arrow keys are named.
const ARROW_NAMES = {
  en: {
    ArrowUp: 'Up arrow',
    ArrowDown: 'Down arrow',
    ArrowLeft: 'Left arrow',
    ArrowRight: 'Right arrow',
  },
  de: {
    ArrowUp: 'Pfeil hoch',
    ArrowDown: 'Pfeil runter',
    ArrowLeft: 'Pfeil links',
    ArrowRight: 'Pfeil rechts',
  },
};
const inputLabelText = (input) =>
  ARROW_NAMES[language][input.slice('code:'.length)] ?? controlInputLabel(language, input);
const inputText = (name) =>
  settings.bindings[name].map(inputLabelText).join(' / ') || page('unbound');
// A key (its inputs, label last, as controls.mjs captureInput prefers) or mouse button
// while a binding waits: Esc cancels, host keys are ignored; 1 when taken.
function captureInputs(inputs) {
  if (!capturing) return 0;
  if (inputs.includes('code:Escape')) capturing = null;
  else {
    const input = inputs.at(-1);
    if (!input || HOST_KEYS.has(input)) return 1;
    settings.bindings = bind(settings.bindings, capturing, input);
    capturing = null;
    save();
    applyBindings();
  }
  menu.dirty = true;
  return 1;
}

// Window ---------------------------------------------------------------------------

const windowText = (k) => `${WINDOW_BASE[0] * k} x ${WINDOW_BASE[1] * k}`;
const windowScales = () => {
  const scales = [];
  for (let k = 2; WINDOW_BASE[0] * k <= usableWidth && WINDOW_BASE[1] * k <= usableHeight; k++)
    scales.push(k);
  return scales.length ? scales : [1];
};
// The automatic window size, the default (user decision 2026-12-17): two thirds of
// the display's height, as the largest whole step of WINDOW_BASE up to there (720
// lines at 1080, 960 at 1440, 1440 at 2160); window points, as SDL gives the display.
const WINDOW_SHARE = 2 / 3;
const autoScale = () => {
  const scales = windowScales();
  return (
    scales.filter((k) => WINDOW_BASE[1] * k <= displayHeight * WINDOW_SHARE).at(-1) ?? scales[0]
  );
};
const windowChoices = () => ['auto', ...windowScales()];
const windowChoiceText = (choice) =>
  choice === 'auto'
    ? own('windowAuto').replace('{size}', windowText(autoScale()))
    : windowText(choice);
function applyWindow() {
  const scales = windowScales();
  const chosen = settings.window.scale;
  if (chosen !== 'auto' && !scales.includes(chosen)) settings.window.scale = scales.at(-1);
  const k = settings.window.scale === 'auto' ? autoScale() : settings.window.scale;
  host.setWindow(settings.window.fullscreen, WINDOW_BASE[0] * k, WINDOW_BASE[1] * k);
}

// Audio ----------------------------------------------------------------------------

const audioCommand = (data) => host.audioCommand(JSON.stringify(data));
function applyAudio() {
  audioCommand({ command: 'volume', ...volumeGains(settings.audio.levels) });
  audioCommand({ command: 'analog-filter', enabled: settings.audio.analog });
  audioCommand({ command: 'audio-profile', profile: settings.audio.profile });
}
function adjustLevel(name, step) {
  const levels = settings.audio.levels;
  levels[name] = volumeDb(name, levels[name] + step);
  audioCommand({ command: 'volume', ...volumeGains(levels) });
  save();
}

// Menu -----------------------------------------------------------------------------

const cycle = (list, value, step) =>
  list[(list.indexOf(value) + step + list.length * 2) % list.length];
const percent = (value, scale) => `${Math.round(value * scale)}%`;
const sizeText = (value) => `${(value * PERCENT).toFixed(1)}%`;
// A control's menu entry: steps while the value can still change.
const controlItem = (name, step, text, extra) => ({
  label: () => page(name),
  value: () => text(crt.controls[name]),
  adjust: (direction) => adjustControl(name, direction * step),
  canAdjust: (direction) => stepped(name, direction * step) !== crt.controls[name],
  samples: () => (crt.limits[name] ?? CONTROL_LIMITS[name]).map(text),
  ...extra,
});
const onOff = () => [state(true), state(false)];

const videoPage = {
  title: () => own('video'),
  items: () => [
    {
      label: () => split(page('crt', { state: '' }))[0],
      value: () => state(crt.enabled),
      adjust: () => setCrtEnabled(!crt.enabled),
      samples: onOff,
    },
    {
      label: () => own('tubeResolution'),
      value: () => own(RESOLUTION_TEXT[settings.crt.resolution]),
      adjust: (step) => {
        settings.crt.resolution = cycle(RESOLUTIONS, settings.crt.resolution, step);
        frame = '';
        save();
      },
      samples: () => RESOLUTIONS.map((id) => own(RESOLUTION_TEXT[id])),
      disabled: () => !crt.enabled,
    },
    controlItem('brightness', BRIGHTNESS_STEP, (v) => percent(v, PERMILLE), {
      disabled: () => !crt.enabled,
    }),
    controlItem('contrast', CONTRAST_STEP, (v) => percent(v, PERCENT), {
      disabled: () => !crt.enabled,
    }),
    {
      label: () => split(page('bezel', { state: '' }))[0],
      value: () => state(settings.crt.bezel),
      adjust: () => setBezel(!settings.crt.bezel),
      samples: onOff,
      disabled: () => !crt.enabled || artwork === null,
    },
    ...SIZE_CONTROLS.map((name) =>
      controlItem(name, SIZE_STEP, sizeText, { disabled: () => !bezelShown() }),
    ),
    {
      label: () => page('defaults'),
      activate: () => resetControls(),
      disabled: () => !crt.enabled,
    },
    {
      label: () => split(page('videoStandard', { rate: '' }))[0],
      value: () =>
        settings.video === 'auto'
          ? page('videoAuto', { hz: detectedVideo === 'pal' ? 50 : 60 })
          : page(settings.video === 'pal' ? 'videoPal' : 'videoNtsc'),
      samples: () => [
        page('videoAuto', { hz: 50 }),
        page('videoAuto', { hz: 60 }),
        page('videoPal'),
        page('videoNtsc'),
      ],
      adjust: (step) => {
        settings.video = cycle(VIDEO_CHOICES, settings.video, step);
        save();
        applyVideo();
      },
    },
    {
      label: () => own('display'),
      value: () => (settings.window.fullscreen ? page('fullscreen') : own('window')),
      adjust: () => toggleFullscreen(),
      samples: () => [page('fullscreen'), own('window')],
    },
    {
      label: () => own('windowSize'),
      value: () => windowChoiceText(settings.window.scale),
      samples: () => windowChoices().map(windowChoiceText),
      adjust: (step) => {
        settings.window.scale = cycle(windowChoices(), settings.window.scale, step);
        save();
        applyWindow();
      },
      disabled: () => settings.window.fullscreen,
    },
  ],
};

const audioPage = {
  title: () => audioCopy().title,
  items: () => [
    ...Object.keys(VOLUME_CONTROLS).map((name) => ({
      label: () => audioCopy()[name],
      value: () => volumeText(settings.audio.levels[name], audioCopy().off),
      adjust: (step) => adjustLevel(name, step),
      canAdjust: (step) => {
        const level = settings.audio.levels[name];
        return volumeDb(name, level + step) !== level;
      },
      samples: () =>
        Array.from({ length: VOLUME_CONTROLS[name].max - VOLUME_MIN_DB + 1 }, (_, i) =>
          volumeText(VOLUME_MIN_DB + i, audioCopy().off),
        ),
    })),
    {
      label: () => audioCopy().filter,
      value: () => (settings.audio.analog ? audioCopy().on : audioCopy().off),
      samples: () => [audioCopy().on, audioCopy().off],
      adjust: () => {
        settings.audio.analog = !settings.audio.analog;
        audioCommand({ command: 'analog-filter', enabled: settings.audio.analog });
        save();
      },
    },
    {
      label: () => own('profile'),
      value: () => audioCopy()[settings.audio.profile]?.[0] ?? settings.audio.profile,
      samples: () => PROFILE_IDS.map((id) => audioCopy()[id]?.[0] ?? id),
      adjust: (step) => {
        settings.audio.profile = cycle(PROFILE_IDS, settings.audio.profile, step);
        audioCommand({ command: 'audio-profile', profile: settings.audio.profile });
        save();
      },
      disabled: () => !settings.audio.analog,
    },
  ],
};

// Gameplay choices belong to a whole session, as on the page: they are fixed once the
// game has started (start.mjs showGameplay).
const GAMEPLAY_KEYS = [
  'bugfixes',
  'preventExploits',
  'fourSaveSlots',
  'instantText',
  'fluidControls',
  'autoOpenDoors',
  'skipIntro',
];
const gamePage = {
  title: () => own('game'),
  items: () =>
    GAMEPLAY_KEYS.map((key) => ({
      label: () => page(key),
      value: () => state(settings.gameplay[key]),
      adjust: () => {
        settings.gameplay = { ...settings.gameplay, [key]: !settings.gameplay[key] };
        save();
      },
      samples: onOff,
      disabled: () => !start.active,
      help: () =>
        start.active ? (OWN_TEXT[language][`${key}Help`] ?? page(`${key}Help`)) : own('gameLocked'),
    })),
};

const sendGame = (data) => host.gameCommand(JSON.stringify(data));
const cheatCopy = () => CHEAT_COPY[language];
let cheatMask = 0;
const cheatsPage = {
  title: () => cheatCopy().title,
  footer: () =>
    language === GERMAN
      ? 'Beim Programmstart sind alle Cheats aus. Erspielte Werte bleiben in Spielständen erhalten.'
      : 'Cheats start off each time you open the program. Saved games keep the gains.',
  items: () =>
    Object.entries(CHEAT).map(([name, bit]) => ({
      label: () => cheatCopy()[name][0],
      value: () => state(cheatMask & bit),
      samples: onOff,
      adjust() {
        cheatMask ^= bit;
        sendGame({ command: 'cheats', mask: cheatMask });
      },
      help: () => cheatCopy()[name][1],
    })),
};
const saves = createSaveMenu({
  host,
  language: () => language,
  text: page,
  atStart: () => start.active,
  inGame: () => start.state === 'running',
  fourSlots: () => settings.gameplay.fourSaveSlots,
  send: sendGame,
});

const controlsPage = {
  title: () => page('controls'),
  items: () => [
    ...BINDABLE.map((name) => ({
      label: () => name,
      value: () => (capturing === name ? page('pressKey') : inputText(name)),
      activate: () => {
        capturing = name;
      },
      help: () => CONTROL_ACTIONS[name][language],
    })),
    {
      label: () => page('defaults'),
      activate: () => {
        settings.bindings = loadBindings({});
        save();
        applyBindings();
      },
    },
  ],
};

// Handbook (src/browser/manual.mjs, docs/MANUAL.md): the page's bilingual guide,
// one text page per chapter, with the current bindings in its texts. The page's
// search needs text entry and is left out here.
const ARROWS = /[↑↓←→]/g,
  ARROW_CODES = { '↑': 'ArrowUp', '↓': 'ArrowDown', '←': 'ArrowLeft', '→': 'ArrowRight' };
// Menu paths keep their arrow as >; arrows of key names become words.
// Titles that name the browser get the standalone program's wording.
const BROWSER_TITLES = {
  'browser-controls': { en: 'Mouse and gamepad', de: 'Maus und Gamepad' },
  'browser-save-options': { en: 'Save and load', de: 'Speichern und laden' },
};
const SAVE_HELP = {
  en: 'Save at a bed or through Options > Save/load game while Jake can move freely. Loading starts at the current room entrance. Export an .srm backup after saving. Import from Options on the standalone start screen. An import replaces all stored games. To load one, choose Start game, then Start saved game at the title. Choose Four save slots before starting if you want to use games 3 and 4.',
  de: 'Speichere an einem Bett oder unter Optionen > Spiel speichern/laden, solange Jake sich frei bewegen kann. Beim Laden beginnt er am Eingang des aktuellen Raums. Exportiere nach dem Speichern eine .srm-Sicherung. Importiere über die Optionen im Standalone-Startbildschirm. Der Import ersetzt alle gespeicherten Spiele. Wähle zum Laden Spiel starten und dann Gesichertes Spiel starten im Titelmenü. Aktiviere vor dem Start Vier Speicherplätze, um Spiel 3 und 4 zu verwenden.',
};
const manualText = (text) =>
  resolveControlText(text.replaceAll('→', '>'), settings.bindings, language).replace(
    ARROWS,
    (arrow) => ARROW_NAMES[language][ARROW_CODES[arrow]],
  );
function chapterLines(id, width) {
  const copy = MANUAL_COPY[language],
    lines = [];
  const heading = (text) => {
    if (lines.length) lines.push({ text: '' });
    for (const line of wrap(font, text, width)) lines.push({ text: line, colour: BRIGHT });
  };
  const paragraph = (text, colour) => {
    for (const line of wrap(font, text, width)) lines.push({ text: line, colour });
  };
  const article = (entry) => {
    heading(
      manualText(
        BROWSER_TITLES[entry.id]?.[language] ??
          (entry.name ? `${entry.name} - ${entry.title[language]}` : entry.title[language]),
      ),
    );
    paragraph(
      manualText(entry.id === 'browser-save-options' ? SAVE_HELP[language] : entry.text[language]),
    );
    if (entry.bindings) {
      for (const name of BINDABLE) lines.push({ text: name, right: inputText(name) });
      lines.push({ text: copy.pause, right: 'P' });
    }
  };
  for (const entry of MANUAL_ARTICLES.filter((entry) => entry.chapter === id)) article(entry);
  if (id === 'equipment')
    for (const category of ['weapon', 'armor']) {
      heading(copy[category]);
      paragraph(copy.tableNote, MUTED);
      lines.push({ text: copy.name, right: copy.strength, colour: MUTED });
      for (const item of MANUAL_EQUIPMENT.filter((item) => item.category === category))
        lines.push({ text: item.name, right: String(item.requiredStrength) });
    }
  if (id === 'magic') {
    heading(copy.spell);
    for (const spell of MANUAL_SPELLS) article(spell);
  }
  return lines;
}
const chapterPage = (chapter) => ({
  title: () => chapter.title[language],
  text: (width) => chapterLines(chapter.id, width),
  footer: (top, rows, all) =>
    own('position')
      .replace('{from}', String(Math.min(all, top + 1)))
      .replace('{to}', String(Math.min(all, top + rows)))
      .replace('{all}', String(all)),
});
const manualPage = {
  title: () => MANUAL_COPY[language].title,
  items: () =>
    MANUAL_CHAPTERS.map((chapter) => ({
      label: () => chapter.title[language],
      activate: (menu) => menu.enter(chapterPage(chapter)),
    })),
};

// Text language (the page's switch, src/data/language.mjs): the game's texts change at
// once, also in a running game (main.mjs loads the language asset), and so does this menu.
const languageName = (code) => split(menuText(code, 'language'))[1];
function setLanguage(code) {
  settings.language = language = code;
  save();
  host.gameCommand(JSON.stringify({ command: 'language', language: code }));
  start.refresh();
}

const rootPage = {
  title: () => own('menu'),
  items: () => [
    {
      label: () => split(page('language'))[0],
      value: () => languageName(language),
      adjust: (step) => setLanguage(cycle(LANGUAGES, language, step)),
      samples: () => LANGUAGES.map(languageName),
    },
    { label: () => own('video'), activate: (menu) => menu.enter(videoPage) },
    { label: () => audioCopy().title, activate: (menu) => menu.enter(audioPage) },
    { label: () => own('game'), activate: (menu) => menu.enter(gamePage) },
    { label: () => page('saves'), activate: (menu) => saves.open(menu) },
    { label: () => cheatCopy().title, activate: (menu) => menu.enter(cheatsPage) },
    { label: () => page('controls'), activate: (menu) => menu.enter(controlsPage) },
    { label: () => MANUAL_COPY[language].title, activate: (menu) => menu.enter(manualPage) },
    // The start screen has its own Quit entry.
    { label: () => own('quit'), activate: () => host.quit(), hidden: () => start.active },
  ],
};

const font = await loadPixelFont();
const menu = new Menu(font, rootPage, { hint: () => own('hint') });

// The supplied logo of the page's start screen, or null (the screen then shows text).
function readLogo() {
  try {
    const bytes = host.readFile(
      new URL('../../src/browser/shadowrun-logo.png', import.meta.url).href,
    );
    const decoded = bytes && host.decodePng(new Uint8Array(bytes));
    return decoded && { width: decoded[0], height: decoded[1], pixels: decoded[2] };
  } catch {
    return null;
  }
}
const start = new StartScreen(
  crt,
  font,
  readLogo(),
  (key) => (key === 'title' ? 'Shadowrun' : own(key)),
  {
    start() {
      start.starting();
      host.gameCommand(JSON.stringify({ command: 'begin', gameplay: settings.gameplay }));
    },
    menu: () => menu.show(),
    quit: () => host.quit(),
  },
);

function toggleFullscreen() {
  settings.window.fullscreen = !settings.window.fullscreen;
  save();
  applyWindow();
}

// Start: the stored settings reach the game, the audio thread and the window.
host.gameCommand(JSON.stringify({ command: 'language', language }));
applyVideo();
applyAudio();
applyBindings();
applyWindow();

globalThis.__display = {
  // One game picture (RGBA, 256 x 224); unchanged pictures cost nothing.
  draw(pixels) {
    start.picture();
    crt.draw(pixels);
  },
  // The window layout for a window size in pixels; 1 if it changed (host.setFrame).
  layout,
  // The GPU time in ms of the CRT filter's last picture (dynamic tube resolution).
  gpuTime,
  // Picture pacing: pictures to take now; holdPacing while paused or in the menu
  // restarts the schedule afterwards.
  pace,
  holdPacing() {
    pacing.resync = true;
  },
  // F9 and F11 (the page's keys).
  toggleCrt: () => setCrtEnabled(!crt.enabled),
  toggleFullscreen,
  // The source pixel under a window pixel, packed as y * 65536 + x, or -1 outside.
  toSource(x, y) {
    if (!inPicture(x, y)) return -1;
    const point = crt.toSource(x, y),
      px = Math.floor(point.x),
      py = Math.floor(point.y);
    if (!(px >= 0 && py >= 0 && px < SNES_PAL_RGB.width && py < SNES_PAL_RGB.height)) return -1;
    return py * 65536 + px;
  },
  // Menu and start screen: whether either takes the input (1 or 0), actions (up,
  // down, left, right, accept, back, and pointer-back for the right mouse button), the
  // mouse in menu pixels and in window pixels, and the menu image for the host
  // (menuPixels; 1 if new, 0 if unchanged).
  menuOpen: () => (menu.open || start.active ? 1 : 0),
  openMenu: () => menu.show(),
  // A key's inputs (newline separated) or a mouse button while a binding waits.
  menuKey: (text) => captureInputs(text.split('\n')),
  menuButton: (button) => captureInputs([`mouse:${button}`]),
  menuAction(name) {
    if (saves.dialogOpen) return;
    if (menu.open) menu.action(name === 'pointer-back' ? 'back' : name);
    else if (name !== 'pointer-back') start.action(name);
  },
  menuPointer(x, y, click, windowX, windowY) {
    if (saves.dialogOpen) return;
    if (menu.open) menu.pointer(x, y, click === 1);
    else if (inPicture(windowX, windowY)) {
      const point = crt.toSource(windowX, windowY);
      start.pointer(point.x, point.y, click === 1);
    }
  },
  saveResult: (result) => saves.saved(result, menu),
  menuPixels: null,
  renderMenu(width, height) {
    saves.poll(menu);
    const image = menu.render(width, height);
    if (!image) return 0;
    this.menuPixels = image.pixels;
    return 1;
  },
};
