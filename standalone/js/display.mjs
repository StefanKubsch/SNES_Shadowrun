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
import { detectedStandard } from '../../src/browser/frame-pacing.mjs';
import { controlInputLabel, menuText } from '../../src/browser/ui-language.mjs';
import { CHEAT_COPY } from '../../src/browser/cheats.mjs';
import {
  BINDABLE,
  DEFAULT_BINDINGS,
  PAD_BIT,
  bind,
  parseBindings,
} from '../../src/browser/controls.mjs';
import { CONTROL_ACTIONS } from '../../src/browser/control-help.mjs';
import { MANUAL_COPY } from '../../src/browser/manual-data.mjs';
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
import { Menu } from './menu.mjs';
import { createHandbook } from './handbook.mjs';
import { createRecordingMenu } from './recording.mjs';
import { createSaveMenu } from './save-menu.mjs';
import { StartScreen } from './start-screen.mjs';
import { createUpdateMenu } from './update-menu.mjs';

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
    pause: 'Game paused',
    resume: 'Resume game',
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
    start: 'Start new game',
    load: 'Load game',
    game: 'Game',
    gameLocked: 'Fixed for this game. Quit and restart the program to change it.',
    loading: 'Loading ...',
    about: 'About this game',
    openProject: 'Open in browser',
    quitQuestion: 'Quit the game?',
    quitConfirm: 'Yes',
    quitCancel: 'No',
    quitUnsaved: 'Progress since your last save will be lost.',
  },
  de: {
    menu: 'Optionen',
    pause: 'Spiel pausiert',
    resume: 'Spiel fortsetzen',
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
    start: 'Neues Spiel starten',
    load: 'Spiel laden',
    game: 'Spiel',
    gameLocked: 'Für dieses Spiel festgelegt. Zum Ändern das Programm beenden und neu starten.',
    loading: 'Lade ...',
    about: 'Über dieses Spiel',
    openProject: 'Im Browser öffnen',
    quitQuestion: 'Spiel beenden?',
    quitConfirm: 'Ja',
    quitCancel: 'Nein',
    quitUnsaved: 'Fortschritt seit dem letzten Speichern geht verloren.',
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
    gameplay: { ...storedGameplay(JSON.stringify(stored.gameplay ?? null)), fourSaveSlots: false },
    // Highlight objects (src/video/object-markers.mjs), enabled until explicitly turned off.
    markers: stored.markers !== false,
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
  const period = refreshHz > 0 ? 1000 / refreshHz : pictureMs(effectiveVideo()),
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

const pictureMs = (video) => (video === 'pal' ? PAL : NTSC).pictureMs;
// SHADOWRUN_DISPLAY_LOG: refreshes with 0, 1 and more new pictures, every five seconds.
const pacingLog = host.displayLog() ? { counts: [0, 0, 0], since: null } : null;
function logPacing(now, taken) {
  pacingLog.counts[Math.min(taken, 2)]++;
  pacingLog.since ??= now;
  if (now - pacingLog.since < 5000) return;
  const [none, one, more] = pacingLog.counts;
  host.log(
    `${(now / 1000).toFixed(1)} s pacing: refreshes with 0/1/2+ pictures ${none}/${one}/${more}, tube gpu ${dynamic.average?.toFixed(1) ?? '-'} ms at scale ${dynamic.scale.toFixed(2)}`,
  );
  pacingLog.counts = [0, 0, 0];
  pacingLog.since = now;
}
// Pictures to take at this refresh (now in ms, pictures ready): all of them. The game
// runs on its own clock (src/game_clock.rs), the newest picture is shown.
function pace(now, ready) {
  if (pacingLog) logPacing(now, ready);
  return ready;
}

// The game, the CRT raster and the picture pacing follow the effective standard.
function applyVideo() {
  const video = effectiveVideo();
  host.setGameClock(pictureMs(video));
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

const windowText = ([width, height]) => `${width} x ${height}`;
const scaledWindow = (scale) => WINDOW_BASE.map((extent) => extent * scale);
const windowScales = () => {
  const scales = [];
  for (let k = 2; WINDOW_BASE[0] * k <= usableWidth && WINDOW_BASE[1] * k <= usableHeight; k++)
    scales.push(k);
  return scales.length ? scales : [1];
};
// Automatic sizing uses three quarters of the display height in window points.
// Round down to a whole 4:3 rectangle within the usable desktop area.
function autoWindow() {
  const maxHeight = Math.min((displayHeight * 3) / 4, usableHeight, (usableWidth * 3) / 4);
  const units = Math.max(1, Math.floor(maxHeight / 3));
  return [units * 4, units * 3];
}
const windowChoices = () => ['auto', ...windowScales()];
const windowChoiceText = (choice) =>
  choice === 'auto'
    ? own('windowAuto').replace('{size}', windowText(autoWindow()))
    : windowText(scaledWindow(choice));
function applyWindow() {
  const scales = windowScales();
  const chosen = settings.window.scale;
  if (chosen !== 'auto' && !scales.includes(chosen)) settings.window.scale = scales.at(-1);
  const size =
    settings.window.scale === 'auto' ? autoWindow() : scaledWindow(settings.window.scale);
  host.setWindow(settings.window.fullscreen, ...size);
}

// Audio ----------------------------------------------------------------------------

const audioCommand = (data) => host.audioCommand(JSON.stringify(data));
function applyAudio() {
  audioCommand({ command: 'volume', ...volumeGains(settings.audio.levels) });
  audioCommand({ command: 'analog-filter', enabled: settings.audio.analog });
  audioCommand({ command: 'audio-profile', profile: settings.audio.profile });
}
function setLevel(name, value) {
  const levels = settings.audio.levels;
  const level = volumeDb(name, value);
  if (level === levels[name]) return;
  levels[name] = level;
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
    ...Object.entries(VOLUME_CONTROLS).map(([name, { max }]) => ({
      label: () => audioCopy()[name],
      value: () => volumeText(settings.audio.levels[name], audioCopy().off),
      slider: {
        position: () => (settings.audio.levels[name] - VOLUME_MIN_DB) / (max - VOLUME_MIN_DB),
        set: (position) => setLevel(name, VOLUME_MIN_DB + position * (max - VOLUME_MIN_DB)),
      },
      adjust: (step) => setLevel(name, settings.audio.levels[name] + step),
      canAdjust: (step) => {
        const level = settings.audio.levels[name];
        return volumeDb(name, level + step) !== level;
      },
      samples: () =>
        Array.from({ length: max - VOLUME_MIN_DB + 1 }, (_, i) =>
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
  'instantText',
  'fluidControls',
  'autoOpenDoors',
  'skipIntro',
];
// Highlight objects is display only: it stays adjustable in a running game, as on the page.
const gamePage = {
  title: () => own('game'),
  items: () => [
    ...GAMEPLAY_KEYS.map((key) => ({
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
    {
      label: () => split(page('markers', { state: '' }))[0],
      value: () => state(settings.markers),
      adjust: () => {
        settings.markers = !settings.markers;
        save();
        host.gameCommand(JSON.stringify({ command: 'markers', on: settings.markers }));
      },
      samples: onOff,
      help: () => page('markersHelp'),
    },
  ],
};

const sendGame = (data) => host.gameCommand(JSON.stringify(data));
let resumeRequested = false;
let debugRoomAvailable = false,
  debugRoomPending = false,
  debugRoomRefused = false;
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
  inGame: () => start.state === 'running',
  send: sendGame,
  load(id) {
    debugRoomPending = false;
    if (start.active) beginGame(id);
    else {
      resumeRequested = true;
      sendGame({ command: 'load-save', id });
    }
  },
});

const recording = createRecordingMenu({
  host,
  language: () => language,
  text: page,
  inGame: () => start.state === 'running',
});
const dialogOpen = () => saves.dialogOpen || recording.dialogOpen;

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

// Text language (the page's switch, src/data/language.mjs): the game's texts change at
// once, also in a running game (main.mjs loads the language asset), and so does this menu.
const languageName = (code) => split(menuText(code, 'language'))[1];
function setLanguage(code) {
  settings.language = language = code;
  save();
  host.gameCommand(JSON.stringify({ command: 'language', language: code }));
  start.refresh();
}

const updates = createUpdateMenu(host, () => language);
const optionsPage = {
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
    saves.files,
    { label: () => cheatCopy().title, activate: (menu) => menu.enter(cheatsPage) },
    { label: () => page('recording'), activate: (menu) => menu.enter(recording.page) },
    { label: () => page('controls'), activate: (menu) => menu.enter(controlsPage) },
    updates.entry,
  ],
};

const pausePage = {
  title: () => own('pause'),
  footer: () => (debugRoomRefused ? page('debugUnavailable') : own('hint')),
  items: () => [
    saves.save,
    saves.load,
    {
      label: () => page('debugRoom'),
      disabled: () => !debugRoomAvailable || debugRoomPending,
      activate(menu) {
        debugRoomPending = true;
        resumeRequested = true;
        sendGame({ command: 'debug-room' });
        menu.close();
      },
    },
    { label: () => own('menu'), activate: (menu) => menu.enter(optionsPage) },
    { label: () => own('quit'), activate: (menu) => menu.enter(quitPage) },
  ],
};

// The question before quitting (user request 2026-12-18), from the start screen, the
// options and the window's close button: Yes and No, with No chosen first; in a
// running game a note says that unsaved progress is lost.
const quitPage = {
  title: () => own('quitQuestion'),
  chosen: 1,
  items: () => {
    const help = start.state === 'running' ? () => own('quitUnsaved') : undefined;
    return [
      { label: () => own('quitConfirm'), activate: () => host.quit(), help },
      { label: () => own('quitCancel'), activate: (menu) => menu.back(), help },
    ];
  },
};
// The window's close button and Alt+F4 ask first (host); the question is shown once.
function requestQuit() {
  if (dialogOpen() || menu.page?.page === quitPage) return;
  if (menu.open) menu.enter(quitPage);
  else menu.show(quitPage);
}

// About this game: the page's "About this project" text (index.html) with its link,
// opened in the system's browser.
const PROJECT_URL = 'https://github.com/StefanKubsch/SNES_Shadowrun';
const aboutPage = {
  title: () => own('about'),
  footer: () => `Version ${host.version}`,
  items: () => [
    {
      label: () => own('openProject'),
      activate: () => host.openUrl(PROJECT_URL),
      help: () => `${page('projectGithub')} ${PROJECT_URL}`,
    },
  ],
};

const font = await loadPixelFont();
const menu = new Menu(font, pausePage, {
  hint: () => own('hint'),
  onClose() {
    debugRoomRefused = false;
    if (start.active) start.setContinue(Boolean(saves.latest()));
  },
});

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
function beginGame(id) {
  start.starting();
  sendGame({ command: 'begin', id, gameplay: settings.gameplay, markers: settings.markers });
}
const start = new StartScreen(
  crt,
  font,
  readLogo(),
  (key) => ({ title: 'Shadowrun', handbook: MANUAL_COPY[language].title })[key] ?? own(key),
  {
    resume() {
      const id = saves.latest();
      if (id) beginGame(id);
      else {
        start.setContinue(false);
        saves.showLoad(menu);
      }
    },
    start: () => beginGame(),
    load: () => saves.showLoad(menu),
    menu: () => menu.show(optionsPage),
    handbook() {
      const { ArrowUp, ArrowDown, ArrowLeft, ArrowRight } = ARROW_NAMES[language];
      const view = createHandbook({
        language,
        bindings: settings.bindings,
        inputText,
        arrowNames: { '↑': ArrowUp, '↓': ArrowDown, '←': ArrowLeft, '→': ArrowRight },
      });
      menu.show({ view });
    },
    about: () => menu.show(aboutPage),
    quit: () => menu.show(quitPage),
  },
);
start.setContinue(Boolean(saves.latest()));

function toggleFullscreen() {
  settings.window.fullscreen = !settings.window.fullscreen;
  save();
  applyWindow();
}

// Start: the stored settings reach the game, the audio thread and the window.
host.gameCommand(JSON.stringify({ command: 'language', language }));
applyVideo();
// The sound follows the game clock; the worklet's rate control holds its queue against
// the sound device's own clock (sample-queue.mjs).
audioCommand({ command: 'rate-control', enabled: true });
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
  // Pictures to take at this refresh: every one delivered (game_clock.rs).
  pace,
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
  takeResumeRequest() {
    const resume = resumeRequested;
    resumeRequested = false;
    return resume ? 1 : 0;
  },
  // Whether the open menu page takes typed text (1 or 0; the host then turns on its
  // text input and keeps letter keys from acting), and that text.
  menuTyping: () => (menu.typing && !dialogOpen() ? 1 : 0),
  menuText(text) {
    if (!dialogOpen()) menu.text(text);
  },
  // Milliseconds until the menu needs drawing again without input (the blinking text
  // cursor), or -1: the host's idle wait ends then.
  menuWakeIn: () => (dialogOpen() ? -1 : menu.wakeIn()),
  openMenu: () => menu.show(start.active ? optionsPage : pausePage),
  // The window's close button (host): ask before quitting.
  requestQuit,
  // A key's inputs (newline separated) or a mouse button while a binding waits.
  menuKey: (text) => captureInputs(text.split('\n')),
  menuButton: (button) => captureInputs([`mouse:${button}`]),
  menuAction(name) {
    if (dialogOpen()) return;
    if (menu.open) menu.action(name === 'pointer-back' ? 'back' : name);
    else if (name !== 'pointer-back') start.action(name);
  },
  menuPointer(x, y, click, windowX, windowY) {
    if (dialogOpen()) return;
    if (menu.open) menu.pointer(x, y, click === 1);
    else if (inPicture(windowX, windowY)) {
      const point = crt.toSource(windowX, windowY);
      start.pointer(point.x, point.y, click === 1);
    }
  },
  saveResult(result) {
    if (result === -3 && start.state === 'starting') start.loadFailed();
    saves.saved(result, menu);
  },
  setDebugRoomAvailable(available) {
    debugRoomAvailable = available === 1;
    if (menu.page?.page === pausePage) menu.dirty = true;
  },
  debugRoomResult(entered) {
    if (!debugRoomPending) return;
    debugRoomPending = false;
    debugRoomRefused = entered !== 1;
    if (debugRoomRefused && !menu.open) menu.show();
    if (menu.page?.page === pausePage) menu.dirty = true;
  },
  menuPixels: null,
  renderMenu(width, height) {
    saves.poll(menu);
    recording.poll(menu);
    updates.poll(menu);
    const image = menu.render(width, height);
    if (!image) return 0;
    this.menuPixels = image.pixels;
    return 1;
  },
};
