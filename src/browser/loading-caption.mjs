// "LOADING GAME DATA" caption under the loading console. It is drawn as glowing
// vector strokes in the wireframe palette and is visible only while game data
// is still loading: boot.mjs calls complete() when the data is ready, which
// plays a short glitch exit. Glyph shapes, stroke widths and glitch timing are
// artwork values, not game or hardware data.
import { WIREFRAME_COLORS } from './loading-animation.mjs';

export const LOADING_CAPTION_TEXT = 'LOADING GAME DATA';

// Stroke font on a 4 x 6 unit cell: each glyph is a list of polylines.
const GLYPHS = {
  A: [
    [
      [0, 6],
      [0, 2],
      [2, 0],
      [4, 2],
      [4, 6],
    ],
    [
      [0, 4],
      [4, 4],
    ],
  ],
  D: [
    [
      [0, 0],
      [3, 0],
      [4, 1],
      [4, 5],
      [3, 6],
      [0, 6],
      [0, 0],
    ],
  ],
  E: [
    [
      [4, 0],
      [0, 0],
      [0, 6],
      [4, 6],
    ],
    [
      [0, 3],
      [3, 3],
    ],
  ],
  G: [
    [
      [4, 1],
      [3, 0],
      [1, 0],
      [0, 1],
      [0, 5],
      [1, 6],
      [3, 6],
      [4, 5],
      [4, 3],
      [2, 3],
    ],
  ],
  I: [
    [
      [1, 0],
      [3, 0],
    ],
    [
      [2, 0],
      [2, 6],
    ],
    [
      [1, 6],
      [3, 6],
    ],
  ],
  L: [
    [
      [0, 0],
      [0, 6],
      [4, 6],
    ],
  ],
  M: [
    [
      [0, 6],
      [0, 0],
      [2, 3],
      [4, 0],
      [4, 6],
    ],
  ],
  N: [
    [
      [0, 6],
      [0, 0],
      [4, 6],
      [4, 0],
    ],
  ],
  O: [
    [
      [1, 0],
      [3, 0],
      [4, 1],
      [4, 5],
      [3, 6],
      [1, 6],
      [0, 5],
      [0, 1],
      [1, 0],
    ],
  ],
  T: [
    [
      [0, 0],
      [4, 0],
    ],
    [
      [2, 0],
      [2, 6],
    ],
  ],
};
const DOT = [
  [
    [1.5, 5.2],
    [2.5, 5.2],
    [2.5, 6],
    [1.5, 6],
    [1.5, 5.2],
  ],
];
const SCRAMBLE = Object.keys(GLYPHS);

// Layout in glyph units; the caption takes a share of its canvas height and width.
const LAYOUT = {
  glyphWidth: 4,
  glyphHeight: 6,
  advance: 6,
  space: 4,
  dotGap: 1,
  dotAdvance: 3,
  dots: 3,
  heightShare: 0.33,
  widthShare: 0.8,
};
// Three passes reproduce the wireframe ribbon: wide halo, body and bright core.
const STROKE = {
  halo: 2.1,
  haloAlpha: 0.16,
  body: 0.8,
  bodyAlpha: 0.55,
  core: 0.3,
  minimumCore: 1,
};
// Seconds. Idle bursts fall into fixed slots so every frame of a burst agrees.
const TIMING = {
  intro: 0.6,
  slot: 2.3,
  burstWindow: 1.6,
  burstChance: 0.75,
  burstMinimum: 0.1,
  burstRange: 0.16,
  step: 0.045,
  outro: 0.5,
  collapse: 0.2,
  dotPeriod: 0.38,
};
// Glitch strengths in glyph units, scaled by the current glitch level.
const GLITCH = {
  bandsMinimum: 2,
  bandsRange: 3,
  bandTop: -1,
  bandBottom: 7,
  shift: 1.8,
  ghostShift: 1.3,
  ghostAlpha: 0.6,
  ghostLevel: 0.3,
  scramble: 0.18,
  verticalJitter: 0.4,
  flicker: 0.1,
  collapsedScale: 0.04,
};
// Independent noise channels, one per random decision.
const NOISE = {
  burstStart: 1,
  burstLength: 2,
  burstOn: 3,
  reveal: 4,
  scramble: 5,
  scrambleGlyph: 6,
  flicker: 7,
  jitter: 8,
  ghost: 9,
  bands: 10,
  bandHeight: 11,
  bandShift: 12,
  bandDim: 13,
};
// Subtracted from noise for symmetric offsets.
const NOISE_CENTRE = 0.5;
const MILLISECONDS_PER_SECOND = 1000;
const CHANNEL_MAX = 255;
const MAXIMUM_PIXEL_RATIO = 2;

const css = ([r, g, b]) =>
  `rgb(${Math.round(r * CHANNEL_MAX)} ${Math.round(g * CHANNEL_MAX)} ${Math.round(b * CHANNEL_MAX)})`;
const COLORS = {
  edge: css(WIREFRAME_COLORS.edge),
  bright: css(WIREFRAME_COLORS.bright),
  dim: css(WIREFRAME_COLORS.dim),
  faint: css(WIREFRAME_COLORS.faint),
};

// Deterministic noise in [0, 1) from integer keys (mulberry32 finalizer).
function noise(...keys) {
  let h = 0x2545f491; // magic-number-ok: hash seed
  for (const key of keys) h = Math.imul(h ^ (key | 0), 0x9e3779b1); // magic-number-ok: golden-ratio hash multiplier
  h = (h + 0x6d2b79f5) | 0; // magic-number-ok: mulberry32 increment
  h = Math.imul(h ^ (h >>> 15), h | 1); // magic-number-ok: mulberry32 shift
  h ^= h + Math.imul(h ^ (h >>> 7), h | 61); // magic-number-ok: mulberry32 shift and constant
  return ((h ^ (h >>> 14)) >>> 0) / 2 ** 32; // magic-number-ok: mulberry32 shift, 32-bit range
}

// Character cells of the caption, in glyph units from its left edge.
function layoutCaption(text) {
  const cells = [];
  let x = 0;
  for (const ch of text) {
    if (ch === ' ') {
      x += LAYOUT.space;
      continue;
    }
    cells.push({ glyph: GLYPHS[ch], x });
    x += LAYOUT.advance;
  }
  const width = x - (LAYOUT.advance - LAYOUT.glyphWidth);
  return { cells, width };
}

export function createLoadingCaption(canvas) {
  const context = canvas.getContext('2d');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const { cells, width: textWidth } = layoutCaption(LOADING_CAPTION_TEXT);
  const fullWidth = textWidth + LAYOUT.dotGap + LAYOUT.dots * LAYOUT.dotAdvance - LAYOUT.dotGap;
  let W = 0,
    H = 0,
    ratio = 1,
    frameId = 0,
    started = performance.now(),
    leaving = null,
    left;
  const finished = new Promise((resolve) => {
    left = resolve;
  });
  canvas.hidden = false;
  canvas.dataset.state = 'loading';

  function strokeCells(list, ox, oy, unit) {
    for (const [width, alpha, color] of [
      [STROKE.halo * unit, STROKE.haloAlpha, COLORS.edge],
      [STROKE.body * unit, STROKE.bodyAlpha, COLORS.edge],
      [Math.max(STROKE.minimumCore, STROKE.core * unit), 1, COLORS.bright],
    ]) {
      context.lineWidth = width;
      context.globalAlpha = alpha * list.alpha;
      context.strokeStyle = list.color ?? color;
      context.beginPath();
      for (const { glyph, x } of list.cells) {
        for (const line of glyph) {
          line.forEach(([gx, gy], i) => {
            const px = ox + (x + gx) * unit,
              py = oy + gy * unit;
            if (i) context.lineTo(px, py);
            else context.moveTo(px, py);
          });
        }
      }
      context.stroke();
    }
  }

  // Glitch level in [0, 1] and the noise step that keeps one glitch image stable.
  function glitchAt(t, now) {
    const step = Math.floor(t / TIMING.step);
    if (leaving !== null) {
      const out = (now - leaving) / MILLISECONDS_PER_SECOND;
      return { level: 1, step, out };
    }
    if (t < TIMING.intro) return { level: 1 - t / TIMING.intro, step, intro: t / TIMING.intro };
    const slot = Math.floor(t / TIMING.slot),
      start = slot * TIMING.slot + noise(slot, NOISE.burstStart) * TIMING.burstWindow,
      length = TIMING.burstMinimum + noise(slot, NOISE.burstLength) * TIMING.burstRange;
    const active =
      noise(slot, NOISE.burstOn) < TIMING.burstChance && t >= start && t < start + length;
    return { level: active ? 1 - (t - start) / length / 2 : 0, step };
  }

  function draw(now) {
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, W, H);
    if (!W || !H) return;
    const unit = Math.min(
      (H * LAYOUT.heightShare) / LAYOUT.glyphHeight,
      (W * LAYOUT.widthShare) / fullWidth,
    );
    const ox = (W - textWidth * unit) / 2,
      oy = (H - LAYOUT.glyphHeight * unit) / 2;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    const t = (now - started) / MILLISECONDS_PER_SECOND;
    const dots = reduced ? LAYOUT.dots : Math.floor(t / TIMING.dotPeriod) % (LAYOUT.dots + 1);
    const dotCells = Array.from({ length: dots }, (_, i) => ({
      glyph: DOT,
      x: textWidth + LAYOUT.dotGap + i * LAYOUT.dotAdvance - 1.5, // magic-number-ok: dot glyph left inset
    }));
    if (reduced) {
      strokeCells({ cells: [...cells, ...dotCells], alpha: 1 }, ox, oy, unit);
      return;
    }
    const { level, step, intro, out } = glitchAt(t, now);
    // Intro: characters appear in random order; unsettled ones show other glyphs.
    const shown = cells.flatMap((cell, i) => {
      if (intro !== undefined && noise(i, NOISE.reveal) > intro) return [];
      if (level > 0 && noise(step, i, NOISE.scramble) < GLITCH.scramble * level) {
        return [
          {
            ...cell,
            glyph:
              GLYPHS[SCRAMBLE[Math.floor(noise(step, i, NOISE.scrambleGlyph) * SCRAMBLE.length)]],
          },
        ];
      }
      return [cell];
    });
    const all = [...shown, ...dotCells];
    let collapse = 1,
      fade = 1;
    if (out !== undefined) {
      const c = (out - (TIMING.outro - TIMING.collapse)) / TIMING.collapse;
      if (c > 0) {
        collapse = Math.max(GLITCH.collapsedScale, 1 - c);
        fade = Math.max(0, 1 - c);
      }
    }
    const flicker = 1 - GLITCH.flicker * noise(step, NOISE.flicker);
    const centreY = oy + (LAYOUT.glyphHeight * unit) / 2;
    context.save();
    context.translate(0, centreY);
    context.scale(1, collapse);
    context.translate(
      0,
      -centreY + (noise(step, NOISE.jitter) - NOISE_CENTRE) * GLITCH.verticalJitter * unit * level,
    ); // magic-number-ok: centre the jitter
    if (level > GLITCH.ghostLevel) {
      const shift = (noise(step, NOISE.ghost) - NOISE_CENTRE) * 2 * GLITCH.ghostShift * unit; // magic-number-ok: symmetric shift
      strokeCells(
        { cells: all, alpha: GLITCH.ghostAlpha * level * fade, color: COLORS.faint },
        ox + shift,
        oy,
        unit,
      );
    }
    if (level <= 0) {
      strokeCells({ cells: all, alpha: flicker * fade }, ox, oy, unit);
    } else {
      // Horizontal bands slide sideways independently, like a torn video line.
      const bands = GLITCH.bandsMinimum + Math.floor(noise(step, NOISE.bands) * GLITCH.bandsRange);
      const top = oy + GLITCH.bandTop * unit,
        bottom = oy + GLITCH.bandBottom * unit;
      let y = top;
      for (let band = 0; band < bands; band++) {
        const next =
          band === bands - 1
            ? bottom
            : y + ((bottom - y) / (bands - band)) * (0.5 + noise(step, band, NOISE.bandHeight)); // magic-number-ok: band height spread
        const shift =
          (noise(step, band, NOISE.bandShift) - NOISE_CENTRE) * 2 * GLITCH.shift * unit * level; // magic-number-ok: symmetric shift
        context.save();
        context.beginPath();
        context.rect(0, y, W, next - y);
        context.clip();
        strokeCells(
          {
            cells: all,
            alpha: flicker * fade,
            color: noise(step, band, NOISE.bandDim) < level / 3 ? COLORS.dim : undefined, // magic-number-ok: share of dim bands
          },
          ox + shift,
          oy,
          unit,
        );
        context.restore();
        y = next;
      }
    }
    context.restore();
    context.globalAlpha = 1;
  }

  function frame(now) {
    frameId = 0;
    draw(now);
    if (leaving !== null && (now - leaving) / MILLISECONDS_PER_SECOND >= TIMING.outro) {
      stop();
      return;
    }
    frameId = requestAnimationFrame(frame);
  }
  function stop() {
    if (frameId) cancelAnimationFrame(frameId);
    frameId = 0;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    canvas.hidden = true;
    canvas.dataset.state = 'done';
    left();
  }
  function resize() {
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    ratio = Math.min(MAXIMUM_PIXEL_RATIO, devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(W * ratio));
    canvas.height = Math.max(1, Math.round(H * ratio));
    if (canvas.dataset.state !== 'done') draw(performance.now());
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  started = performance.now();
  frameId = requestAnimationFrame(frame);

  return {
    finished,
    // Game data is ready: glitch out, or vanish at once under reduced motion.
    complete() {
      if (leaving !== null || canvas.dataset.state === 'done') return finished;
      canvas.dataset.state = 'leaving';
      if (reduced) stop();
      else leaving = performance.now();
      return finished;
    },
    dispose() {
      observer.disconnect();
      if (canvas.dataset.state !== 'done') stop();
    },
  };
}
