import { soundtrackCopy } from './soundtrack-ui.mjs';
import { createOverlayDialog } from './overlay-dialog.mjs';
import { AUDIO_PROFILES, DEFAULT_AUDIO_PROFILE } from './audio-profiles.mjs';
import { createAudioFrequencyChart } from './audio-frequency-chart.mjs';
import { VOLUME_CONTROLS, VOLUME_MIN_DB, volumeDb, volumeText } from './audio-volume.mjs';

const NANOFARADS_PER_FARAD = 1e9,
  OHMS_PER_KILOOHM = 1000,
  HZ_PER_KHZ = 1000;

// Also the standalone host's audio menu (standalone/js/display.mjs).
export const AUDIO_COPY = {
  en: {
    title: 'Audio',
    volume: 'Volume',
    master: 'Master',
    music: 'Original music',
    effects: 'Sound effects',
    volumeHelp:
      'Music and effects can rise up to 12 dB above the original level. Master only lowers the whole output and leaves the sound unchanged. A limiter catches rare peaks above full scale.',
    filter: 'Analog audio filter',
    on: 'on',
    off: 'off',
    filterHelp:
      'Console-style output for original music and effects. Off plays unfiltered digital audio.',
    profiles: 'Choose an audio profile',
    help: 'Alternative sounds to try, not measurements of original consoles.',
    curve: 'Frequency response',
    bass: 'Bass',
    treble: 'Treble',
    difference: 'Difference from Standard',
    input: 'Input',
    lowPass: 'Low-pass',
    pal_1chip_nominal_100n_100k: [
      'PAL 1CHIP · Standard',
      'The usual console sound: slightly softer deep bass and high treble.',
    ],
    pal_1chip_reference_150n_100k: [
      'Comparison · More deep bass',
      'Keeps a little more deep bass than Standard.',
    ],
    pal_1chip_150n_47k: [
      'Comparison · Less deep bass',
      'Reduces deep bass a little more than Standard.',
    ],
    pal_1chip_100n_150k: [
      'Comparison · More deep bass (alternative)',
      'A different setup with the same sound and curve as “More deep bass”.',
    ],
    pal_1chip_optional_lp12k: [
      'Experiment · Softer treble',
      'More deep bass and softer high treble. This experimental profile also plays a little quieter, even with the filter off.',
    ],
  },
  de: {
    title: 'Audio',
    volume: 'Lautstärke',
    master: 'Gesamt',
    music: 'Originalmusik',
    effects: 'Soundeffekte',
    volumeHelp:
      'Musik und Effekte lassen sich bis 12 dB über den Originalpegel anheben. Gesamt senkt nur die ganze Ausgabe ab und lässt den Klang unverändert. Ein Limiter fängt seltene Spitzen über Vollaussteuerung ab.',
    filter: 'Analoger Audiofilter',
    on: 'ein',
    off: 'aus',
    filterHelp: 'Konsolenklang für Originalmusik und Effekte. Aus: ungefilterter Digitalton.',
    profiles: 'Wähle ein Audioprofil',
    help: 'Klangvarianten zum Ausprobieren; keine Messungen an Originalkonsolen.',
    curve: 'Frequenzkurve',
    bass: 'Bässe',
    treble: 'Höhen',
    difference: 'Unterschied zu Standard',
    input: 'Eingang',
    lowPass: 'Tiefpass',
    pal_1chip_nominal_100n_100k: [
      'PAL 1CHIP · Standard',
      'Der gewohnte Konsolenklang: etwas sanftere tiefste Bässe und oberste Höhen.',
    ],
    pal_1chip_reference_150n_100k: [
      'Vergleich · Mehr Tiefbass',
      'Behält etwas mehr tiefe Bässe als Standard.',
    ],
    pal_1chip_150n_47k: [
      'Vergleich · Weniger Tiefbass',
      'Dämpft die tiefen Bässe etwas stärker als Standard.',
    ],
    pal_1chip_100n_150k: [
      'Vergleich · Mehr Tiefbass (Alternative)',
      'Ein anderer Aufbau mit demselben Klang und derselben Kurve wie „Mehr Tiefbass“.',
    ],
    pal_1chip_optional_lp12k: [
      'Experiment · Sanftere Höhen',
      'Mehr Tiefbass und sanftere hohe Töne. Dieses experimentelle Profil spielt auch etwas leiser, selbst bei ausgeschaltetem Filter.',
    ],
  },
};

export function createAudioSettings({
  frame,
  opener,
  returnFocus,
  soundtrackControls,
  enabled,
  profile,
  volume = {},
  onOpen,
  onClose,
  onChange,
  onVolume = () => {},
}) {
  volume = Object.fromEntries(
    Object.keys(VOLUME_CONTROLS).map((name) => [name, volumeDb(name, volume[name])]),
  );
  const content = document.createElement('div');
  let language = 'en';
  if (!Object.hasOwn(AUDIO_PROFILES, profile)) profile = DEFAULT_AUDIO_PROFILE;
  if (soundtrackControls) soundtrackControls.hidden = false;
  const overlay = createOverlayDialog({
    id: 'audio-settings',
    titles: { en: AUDIO_COPY.en.title, de: AUDIO_COPY.de.title },
    frame,
    opener,
    returnFocus,
    content,
    onOpen,
    onClose,
  });
  // The frequency chart computes every profile's response (tens of milliseconds), so it
  // is built at the first opening, not while the page's loading animation runs.
  let chart = null;
  function render(withChart = chart !== null) {
    chart = withChart
      ? createAudioFrequencyChart({ copy: AUDIO_COPY[language], language, profile, enabled })
      : null;
    const copy = AUDIO_COPY[language],
      filterCard = document.createElement('section'),
      filter = document.createElement('button'),
      filterHelp = document.createElement('p'),
      profiles = document.createElement('fieldset'),
      legend = document.createElement('legend'),
      help = document.createElement('p');
    overlay.setLanguage(language);
    filterCard.className = 'overlay-card';
    filterCard.classList.add('audio-filter-card');
    filter.id = 'analog-audio';
    filter.type = 'button';
    const syncFilter = () => {
      filter.setAttribute('aria-pressed', String(enabled));
      filter.textContent = `${copy.filter}: ${copy[enabled ? 'on' : 'off']}`;
      profiles.disabled = !enabled;
    };
    syncFilter();
    filter.addEventListener('click', () => {
      enabled = !enabled;
      syncFilter();
      chart?.update(profile, enabled);
      onChange({ enabled, profile });
    });
    filterHelp.id = 'audio-filter-help';
    filterHelp.textContent = copy.filterHelp + (soundtrackCopy[language]?.filterNote ?? '');
    filter.setAttribute('aria-describedby', filterHelp.id);
    filterCard.append(filter, filterHelp);
    const volumeCard = volumeControls(copy);
    profiles.className = 'audio-profile-list';
    legend.textContent = copy.profiles;
    help.id = 'audio-profiles-help';
    help.textContent = copy.help;
    profiles.setAttribute('aria-describedby', help.id);
    profiles.append(legend, help);
    for (const id of Object.keys(AUDIO_PROFILES)) {
      const card = document.createElement('div'),
        label = document.createElement('label'),
        radio = document.createElement('input'),
        name = document.createElement('span'),
        description = document.createElement('p');
      card.className = 'overlay-card';
      radio.type = 'radio';
      radio.name = 'audio-profile';
      radio.value = id;
      radio.checked = profile === id;
      name.textContent = copy[id][0];
      description.id = `audio-${id}-help`;
      const parameters = AUDIO_PROFILES[id].parameters,
        nanoFarads = parameters.inputCapacitanceF * NANOFARADS_PER_FARAD,
        kiloOhms = parameters.inputResistanceOhm / OHMS_PER_KILOOHM;
      description.textContent = `${copy[id][1]} ${copy.input}: ${nanoFarads.toLocaleString(language)} nF / ${kiloOhms.toLocaleString(language)} kΩ.`;
      if (parameters.mixerLowPassHz)
        description.textContent += ` ${copy.lowPass}: ${(parameters.mixerLowPassHz / HZ_PER_KHZ).toLocaleString(language)} kHz.`;
      radio.setAttribute('aria-describedby', description.id);
      radio.addEventListener('change', () => {
        if (!enabled || !radio.checked) return;
        profile = id;
        chart?.update(profile, enabled);
        onChange({ enabled, profile });
      });
      label.append(radio, name);
      card.append(label, description);
      profiles.append(card);
    }
    const chartElements = chart ? [chart.element] : [];
    // Two columns: volume beside the soundtrack card, then the profiles beside the
    // filter switch above its frequency chart. Without the soundtrack card (production)
    // the filter switch takes its place beside the volume.
    if (soundtrackControls) {
      const output = document.createElement('div');
      output.className = 'audio-output-column';
      output.append(filterCard, ...chartElements);
      content.replaceChildren(volumeCard, soundtrackControls, profiles, output);
    } else content.replaceChildren(volumeCard, filterCard, profiles, ...chartElements);
  }
  // One slider per control in whole dB; its lowest position mutes.
  function volumeControls(copy) {
    const card = document.createElement('section'),
      heading = document.createElement('h3'),
      help = document.createElement('p');
    card.className = 'overlay-card audio-volume-card';
    heading.textContent = copy.volume;
    help.id = 'audio-volume-help';
    help.textContent = copy.volumeHelp;
    card.append(heading);
    for (const [name, { max }] of Object.entries(VOLUME_CONTROLS)) {
      const label = document.createElement('label'),
        text = document.createElement('span'),
        value = document.createElement('output'),
        slider = document.createElement('input');
      slider.id = `audio-volume-${name}`;
      slider.type = 'range';
      slider.min = String(VOLUME_MIN_DB);
      slider.max = String(max);
      slider.step = '1';
      slider.value = String(volume[name]);
      slider.setAttribute('aria-describedby', help.id);
      label.htmlFor = slider.id;
      text.textContent = `${copy[name]}:`;
      value.htmlFor = slider.id;
      const show = () => {
        value.value = volumeText(volume[name], copy.off);
      };
      show();
      slider.addEventListener('input', () => {
        volume = { ...volume, [name]: volumeDb(name, slider.value) };
        show();
        onVolume(volume);
      });
      label.append(text, slider, value);
      card.append(label);
    }
    card.append(help);
    return card;
  }
  render();
  return {
    get isOpen() {
      return overlay.isOpen;
    },
    get enabled() {
      return enabled;
    },
    get profile() {
      return profile;
    },
    get volume() {
      return volume;
    },
    setLanguage(code) {
      language = code === 'de' ? 'de' : 'en';
      render();
    },
    open() {
      if (!chart) render(true);
      overlay.open();
    },
  };
}
