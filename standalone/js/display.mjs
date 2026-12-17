// The picture output and the menu of the standalone host.
//
// Picture: the unchanged CRT filter (src/crt/crt.mjs) on the WebGL 2 subset of
// js/webgl2.mjs, set up as the page does (start.mjs): PAL source, Sony PVM-20M2E
// monitor, the tube on by default with the page's preset. There is no bezel yet, so
// the tube shows the largest picture, as the page does without its bezel (showCrt).
//
// Menu (user decisions 2026-12-17): outside the game picture at window resolution in
// the game's pixel style (js/menu.mjs); Esc, the gamepad's Home or Select+Start open
// it; the first version holds the video and audio settings. Texts come from the
// page where it has them (ui-language.mjs, audio-settings.mjs). Settings are kept in
// settings.json beside the save (host.readSettings).
import { createCrt } from '../../src/crt/crt.mjs';
import { DEFAULT_CONTROLS, normalizeControls } from '../../src/crt/controls.mjs';
import { SNES_PAL_RGB, SNES_PAL_RGB_60, SONY_PVM_20M2E } from '../../src/crt/profiles.mjs';
import { NTSC, PAL } from '../../src/constants/video-standard.mjs';
import { detectedStandard } from '../../src/browser/frame-pacing.mjs';
import { menuText } from '../../src/browser/ui-language.mjs';
import { AUDIO_COPY } from '../../src/browser/audio-settings.mjs';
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

const host = globalThis.__host;

// Preset of start.mjs: V.SIZE 110 % narrows the PAL borders above and below.
const PRESET_VERTICAL_SIZE = 1.1;
const SIZE_CONTROLS = ['horizontalSize', 'verticalSize'];
// Menu steps: brightness and contrast in the page's slider units (per mille of the
// bias, percent of the gain), shown as the page shows them.
const BRIGHTNESS_STEP = 0.005,
  CONTRAST_STEP = 0.05,
  PERMILLE = 1000,
  PERCENT = 100;
// Window sizes: whole multiples of a 4:3 base that fit the usable display area.
const WINDOW_BASE = [320, 240];
const VIDEO_CHOICES = ['auto', 'pal', 'ntsc'];
const PROFILE_IDS = Object.keys(AUDIO_PROFILES);

// Texts the page has no counterpart for.
const OWN_TEXT = {
  en: {
    menu: 'Menu',
    resume: 'Continue',
    video: 'Video',
    audio: 'Audio',
    quit: 'Quit game',
    back: 'Back',
    display: 'Display',
    window: 'Window',
    windowSize: 'Window size',
    profile: 'Audio profile',
    hint: 'Enter: choose   Esc: back',
  },
  de: {
    menu: 'Menü',
    resume: 'Weiter',
    video: 'Video',
    audio: 'Audio',
    quit: 'Spiel beenden',
    back: 'Zurück',
    display: 'Anzeige',
    window: 'Fenster',
    windowSize: 'Fenstergröße',
    profile: 'Audioprofil',
    hint: 'Enter: wählen   Esc: zurück',
  },
};
const language = host.locale() === 'de' ? 'de' : 'en';
const own = (key) => OWN_TEXT[language][key];
const page = (key, values) => menuText(language, key, values);
const audioCopy = AUDIO_COPY[language];
// A page phrase "Label: value" split for the menu's columns.
const split = (phrase) => {
  const at = phrase.indexOf(': ');
  return at < 0 ? [phrase, ''] : [phrase.slice(0, at), phrase.slice(at + 2)];
};
const state = (on) => page(on ? 'on' : 'off');

// Settings -------------------------------------------------------------------------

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
      brightness: Number.isFinite(crt.brightness) ? crt.brightness : DEFAULT_CONTROLS.brightness,
      contrast: Number.isFinite(crt.contrast) ? crt.contrast : DEFAULT_CONTROLS.contrast,
    },
    video: VIDEO_CHOICES.includes(stored.video) ? stored.video : 'auto',
    window: {
      fullscreen: window.fullscreen === true,
      scale: Number.isInteger(window.scale) ? window.scale : 3,
    },
    audio: {
      levels: Object.fromEntries(
        Object.keys(VOLUME_CONTROLS).map((name) => [name, volumeDb(name, audio.levels?.[name])]),
      ),
      analog: audio.analog !== false,
      profile: PROFILE_IDS.includes(audio.profile) ? audio.profile : DEFAULT_AUDIO_PROFILE,
    },
  };
}
const settings = loadSettings();
const save = () => host.writeSettings(JSON.stringify(settings, null, 2));

// Picture --------------------------------------------------------------------------

const [refreshHz, usableWidth, usableHeight] = host.windowInfo();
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
  controls: {
    ...DEFAULT_CONTROLS,
    verticalSize: PRESET_VERTICAL_SIZE,
    brightness: settings.crt.brightness,
    contrast: settings.crt.contrast,
  },
});
const preferred = { ...crt.controls };

// start.mjs showCrt without a bezel: the tube takes the largest sizes.
function showCrt() {
  const sizes = {};
  for (const name of SIZE_CONTROLS) {
    const size = crt.enabled ? crt.limits[name][1] : preferred[name];
    if (crt.controls[name] !== size) sizes[name] = size;
  }
  if (Object.keys(sizes).length) crt.setControls(sizes);
}
showCrt();

function setCrtEnabled(enabled) {
  crt.setEnabled(enabled);
  showCrt();
  settings.crt.enabled = crt.enabled;
  save();
}
function adjustControl(name, step) {
  const value = normalizeControls(
    { ...crt.controls, [name]: crt.controls[name] + step },
    crt.limits,
  )[name];
  crt.setControls({ [name]: Math.round(value * PERMILLE) / PERMILLE });
  settings.crt[name] = crt.controls[name];
  save();
}

// The game, the CRT raster and the picture pacing follow the effective standard.
function applyVideo() {
  const video = effectiveVideo();
  crt.setSource(sourceFor(video));
  showCrt();
  host.gameCommand(JSON.stringify({ command: 'video', video }));
}

// Window ---------------------------------------------------------------------------

const windowScales = () => {
  const scales = [];
  for (let k = 2; WINDOW_BASE[0] * k <= usableWidth && WINDOW_BASE[1] * k <= usableHeight; k++)
    scales.push(k);
  return scales.length ? scales : [1];
};
function applyWindow() {
  const scales = windowScales();
  if (!scales.includes(settings.window.scale)) settings.window.scale = scales.at(-1);
  const k = settings.window.scale;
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

const videoPage = {
  title: () => own('video'),
  items: () => [
    {
      label: () => split(page('crt', { state: '' }))[0],
      value: () => state(crt.enabled),
      adjust: () => setCrtEnabled(!crt.enabled),
    },
    {
      label: () => page('brightness'),
      value: () => percent(crt.controls.brightness, PERMILLE),
      adjust: (step) => adjustControl('brightness', step * BRIGHTNESS_STEP),
      disabled: () => !crt.enabled,
    },
    {
      label: () => page('contrast'),
      value: () => percent(crt.controls.contrast, PERCENT),
      adjust: (step) => adjustControl('contrast', step * CONTRAST_STEP),
      disabled: () => !crt.enabled,
    },
    {
      label: () => split(page('videoStandard', { rate: '' }))[0],
      value: () =>
        settings.video === 'auto'
          ? page('videoAuto', { hz: detectedVideo === 'pal' ? 50 : 60 })
          : page(settings.video === 'pal' ? 'videoPal' : 'videoNtsc'),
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
    },
    {
      label: () => own('windowSize'),
      value: () =>
        `${WINDOW_BASE[0] * settings.window.scale} x ${WINDOW_BASE[1] * settings.window.scale}`,
      adjust: (step) => {
        settings.window.scale = cycle(windowScales(), settings.window.scale, step);
        save();
        applyWindow();
      },
      disabled: () => settings.window.fullscreen,
    },
    { label: () => own('back'), activate: (menu) => menu.back() },
  ],
};

const audioPage = {
  title: () => audioCopy.title,
  items: () => [
    ...Object.keys(VOLUME_CONTROLS).map((name) => ({
      label: () => audioCopy[name],
      value: () => volumeText(settings.audio.levels[name], audioCopy.off),
      adjust: (step) => adjustLevel(name, step),
    })),
    {
      label: () => audioCopy.filter,
      value: () => (settings.audio.analog ? audioCopy.on : audioCopy.off),
      adjust: () => {
        settings.audio.analog = !settings.audio.analog;
        audioCommand({ command: 'analog-filter', enabled: settings.audio.analog });
        save();
      },
    },
    {
      label: () => own('profile'),
      value: () => audioCopy[settings.audio.profile]?.[0] ?? settings.audio.profile,
      adjust: (step) => {
        settings.audio.profile = cycle(PROFILE_IDS, settings.audio.profile, step);
        audioCommand({ command: 'audio-profile', profile: settings.audio.profile });
        save();
      },
      disabled: () => !settings.audio.analog,
    },
    { label: () => own('back'), activate: (menu) => menu.back() },
  ],
};

const rootPage = {
  title: () => own('menu'),
  items: () => [
    { label: () => own('resume'), activate: (menu) => menu.close() },
    { label: () => own('video'), activate: (menu) => menu.enter(videoPage) },
    { label: () => audioCopy.title, activate: (menu) => menu.enter(audioPage) },
    { label: () => own('quit'), activate: () => host.quit() },
  ],
};

const menu = new Menu(await loadPixelFont(), rootPage, { hint: () => own('hint') });

function toggleFullscreen() {
  settings.window.fullscreen = !settings.window.fullscreen;
  save();
  applyWindow();
}

// Start: the stored settings reach the game, the audio thread and the window.
applyVideo();
applyAudio();
applyWindow();

// The volume floor, for the audio page's lowest step.
void VOLUME_MIN_DB;

globalThis.__display = {
  // One game picture (RGBA, 256 x 224); unchanged pictures cost nothing.
  draw(pixels) {
    crt.draw(pixels);
  },
  // Width over height of the output, which the host fits into the window.
  aspect: () => crt.layout.aspect,
  // The canvas box in window pixels from the window's top left.
  resize(left, top, width, height) {
    resizeCanvas(canvas, left, top, width, height);
  },
  // F9 and F11 (the page's keys).
  toggleCrt: () => setCrtEnabled(!crt.enabled),
  toggleFullscreen,
  // The source pixel under a window pixel, packed as y * 65536 + x, or -1 outside.
  toSource(x, y) {
    const point = crt.toSource(x, y),
      px = Math.floor(point.x),
      py = Math.floor(point.y);
    if (!(px >= 0 && py >= 0 && px < SNES_PAL_RGB.width && py < SNES_PAL_RGB.height)) return -1;
    return py * 65536 + px;
  },
  // Menu: open state, actions (up, down, left, right, accept, back), the mouse in
  // menu pixels, and the image for the host (menuPixels; 1 if new, 0 if unchanged).
  menuOpen: () => (menu.open ? 1 : 0),
  openMenu: () => menu.show(),
  menuAction: (name) => menu.action(name),
  menuPointer: (x, y, click) => menu.pointer(x, y, click === 1),
  menuPixels: null,
  renderMenu(width, height) {
    const image = menu.render(width, height);
    if (!image) return 0;
    this.menuPixels = image.pixels;
    return 1;
  },
};
