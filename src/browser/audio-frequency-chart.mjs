import { AUDIO_PROFILES, DEFAULT_AUDIO_PROFILE } from './audio-profiles.mjs';
import { audioFrequencyResponse } from './audio-frequency-response.mjs';

const IDS = Object.keys(AUDIO_PROFILES),
  MIN_HZ = 20,
  MAX_HZ = 16000,
  MIN_DB = -15,
  LEFT = 48,
  TOP = 32,
  WIDTH = 628,
  HEIGHT = 160,
  DB_TICKS = [0, -3, -6, -9, -12, -15],
  HZ_TICKS = [
    [20, '20'],
    [100, '100'],
    [1000, '1k'],
    [10000, '10k'],
    [16000, '16k'],
  ],
  LABEL_GAP = 8,
  LABEL_BASELINE = 4,
  TICK_LABEL_Y = TOP + HEIGHT + 18,
  UNIT_LABEL_Y = 12,
  AXIS_LABEL_Y = 237,
  FREQUENCIES = Array.from({ length: 241 }, (_, i) => MIN_HZ * (MAX_HZ / MIN_HZ) ** (i / 240)),
  READOUT_HZ = [20, 1000, 15000],
  RESPONSES = new Map();

function svgElement(tag, attributes = {}, text) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  if (text !== undefined) node.textContent = text;
  return node;
}

const x = (hz) => LEFT + (Math.log(hz / MIN_HZ) / Math.log(MAX_HZ / MIN_HZ)) * WIDTH,
  y = (db) => TOP + (db / MIN_DB) * HEIGHT;

export function createAudioFrequencyChart({ copy, language, profile, enabled }) {
  const figure = document.createElement('figure'),
    caption = document.createElement('figcaption'),
    heading = document.createElement('h3'),
    status = document.createElement('p'),
    readout = document.createElement('p'),
    svg = svgElement('svg', {
      viewBox: '0 0 700 244',
      role: 'img',
      'aria-labelledby': 'audio-response-title audio-response-description',
    });
  figure.id = 'audio-frequency-chart';
  figure.className = 'overlay-card audio-frequency-chart';
  heading.textContent = copy.curve;
  readout.className = 'audio-response-readout';
  readout.setAttribute('role', 'status');
  const baselineLabel = document.createElement('span'),
    comparisonLabel = document.createElement('span');
  baselineLabel.className = 'audio-chart-key is-baseline';
  baselineLabel.textContent = copy[DEFAULT_AUDIO_PROFILE][0];
  comparisonLabel.className = 'audio-chart-key is-comparison';
  status.append(baselineLabel, comparisonLabel);
  caption.append(heading, status);
  const title = svgElement('title', { id: 'audio-response-title' }),
    description = svgElement('desc', { id: 'audio-response-description' });
  svg.append(title, description);
  for (const db of DB_TICKS) {
    svg.append(
      svgElement('line', {
        x1: LEFT,
        x2: LEFT + WIDTH,
        y1: y(db),
        y2: y(db),
        class: 'audio-chart-grid',
      }),
      svgElement(
        'text',
        { x: LEFT - LABEL_GAP, y: y(db) + LABEL_BASELINE, 'text-anchor': 'end' },
        `${db}`,
      ),
    );
  }
  for (const [hz, label] of HZ_TICKS) {
    svg.append(
      svgElement('line', {
        x1: x(hz),
        x2: x(hz),
        y1: TOP,
        y2: TOP + HEIGHT,
        class: 'audio-chart-grid',
      }),
      svgElement('text', { x: x(hz), y: TICK_LABEL_Y, 'text-anchor': 'middle' }, label),
    );
  }
  svg.append(
    svgElement('text', { x: LEFT - LABEL_GAP, y: UNIT_LABEL_Y, 'text-anchor': 'end' }, 'dB'),
    svgElement('text', { x: LEFT, y: AXIS_LABEL_Y }, copy.bass),
    svgElement('text', { x: LEFT + WIDTH / 2, y: AXIS_LABEL_Y, 'text-anchor': 'middle' }, 'Hz'),
    svgElement('text', { x: LEFT + WIDTH, y: AXIS_LABEL_Y, 'text-anchor': 'end' }, copy.treble),
  );
  const paths = new Map();
  for (const id of IDS) {
    if (!RESPONSES.has(id))
      RESPONSES.set(id, {
        curve: audioFrequencyResponse(id, FREQUENCIES),
        readout: audioFrequencyResponse(id, READOUT_HZ),
      });
    const path = svgElement('path', {
      d: RESPONSES.get(id)
        .curve.map((db, i) => `${i ? 'L' : 'M'}${x(FREQUENCIES[i]).toFixed(2)},${y(db).toFixed(2)}`)
        .join(' '),
      class: `audio-response-line ${id === DEFAULT_AUDIO_PROFILE ? 'is-baseline' : 'is-comparison'}`,
      'data-profile': id,
    });
    path.append(svgElement('title', {}, copy[id][0]));
    paths.set(id, path);
    svg.append(path);
  }
  figure.append(caption, svg, readout);
  function update(selected, filterEnabled) {
    figure.dataset.profile = selected;
    figure.dataset.enabled = String(filterEnabled);
    figure.setAttribute('aria-disabled', String(!filterEnabled));
    const name = copy[selected][0];
    comparisonLabel.hidden = selected === DEFAULT_AUDIO_PROFILE;
    readout.hidden = selected === DEFAULT_AUDIO_PROFILE;
    comparisonLabel.textContent = name;
    title.textContent = `${copy.curve}: ${name}`;
    readout.textContent =
      `${copy.difference}: ` +
      READOUT_HZ.map(
        (hz, i) =>
          `${hz.toLocaleString(language)} Hz: ${(RESPONSES.get(selected).readout[i] - RESPONSES.get(DEFAULT_AUDIO_PROFILE).readout[i]).toLocaleString(language, { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero' })} dB`,
      ).join(' · ');
    description.textContent = `${copy[DEFAULT_AUDIO_PROFILE][0]} / ${name}. ${readout.textContent}`;
    for (const [id, path] of paths)
      path.style.display = id === DEFAULT_AUDIO_PROFILE || id === selected ? '' : 'none';
    // Keep the standard visible under the selected comparison curve.
    svg.append(paths.get(selected));
  }
  update(profile, enabled);
  return { element: figure, update };
}
