import { consoleBrandCanvas } from './console-branding.mjs';

// Adapted from the user's shadowrun_snes_green_wireframe_v6.html reference.
// Mesh dimensions, colors and motion curves are artwork values, not hardware data.
// Artwork values for the red power light and its depth-tested ribbon glow.
// PAL fascia proportions and control placement matched to the supplied photograph.
const PAL_PANEL = { x: 0, z: -19, width: 166, depth: 178, radius: 8, y: 56.25 };
const PAL_CONTROLS = {
  x: 55,
  z: 43,
  frameWidth: 33,
  frameDepth: 40,
  frameRadius: 5.5,
  frameY: 56.5,
  insetWidth: 27.5,
  insetDepth: 34.5,
  insetRadius: 3.5,
  insetY: 56.75,
  edgeWidth: 0.85,
  insetEdgeWidth: 0.75,
  ejectWidth: 65,
  ejectDepth: 39,
  ejectRadius: 5.5,
  ejectFaceWidth: 62,
  ejectFaceDepth: 36,
  ejectFaceRadius: 5,
  ejectY: 56.7,
  ejectHeight: 4.4,
  resetWidth: 25,
  resetDepth: 32,
  resetRadius: 3,
  resetY: 56.9,
  resetHeight: 1.3,
};
const POWER_SLIDER = {
  z: 47.5,
  width: 25,
  depth: 26,
  radius: 2.1,
  y: 57,
  height: 1.35,
  gripZ: 43.5,
  gripDepth: 7,
  gripRadius: 1.8,
  gripY: 58.35,
  gripShoulderDepth: 5.5,
  gripShoulderRadius: 1.3,
  gripShoulderY: 61.4,
  gripTopZ: 43,
  gripTopWidth: 24,
  gripTopDepth: 4,
  gripTopRadius: 1.1,
  gripTopY: 62.2,
  travel: 8,
};
const PAL_PRINT = {
  power: { z: 55.5, y: 58.65, height: 4.2 },
  eject: { z: 52, y: 61.3, height: 4.8 },
  reset: { z: 53, y: 58.4, height: 4.1 },
  onOff: {
    x: -78.5,
    onZ: 36,
    offZ: 43,
    y: 56.65,
    height: 3.5,
    circleX: -73.3,
    circleWidth: 1.6,
    circleDepth: 1.8,
    circleRadius: 0.75,
    edgeWidth: 0.55,
  },
  nintendo: { x: -51, z: 79, width: 29 },
  snes: { x: -32, z: 96, width: 68 },
  brandLift: 0.4,
  ledCaptionZ: 86,
  ledCaptionHeight: 3.4,
};
// Relative cartridge geometry from Ressources/ShadowrunCartridge.png.
const PAL_CARTRIDGE = {
  height: 92,
  halfWidth: 63.5,
  notch: { first: 60.2, count: 6, step: 4.3, height: 3.55, depth: 2.7, samples: 12, sideStart: 60 },
  label: {
    y: 67,
    outerWidth: 109.2,
    outerHeight: 40.5,
    outerRadius: 5,
    innerWidth: 107.8,
    innerHeight: 39,
    innerRadius: 4.5,
    imageWidth: 106.8,
    imageHeight: 37.7,
    outerLift: 0.2,
    innerLift: 0.34,
    imageLift: 0.46,
    outerEdge: 0.9,
    innerEdge: 0.7,
  },
  grip: {
    y: 32.3,
    outerWidth: 76.5,
    outerHeight: 9.2,
    outerRadius: 4.6,
    innerWidth: 73.7,
    innerHeight: 6.6,
    innerRadius: 3.3,
    outerLift: 0.21,
    innerLift: 0.36,
    sections: 3,
    ribs: 6,
    ribFirst: 30.05,
    ribStep: 0.9,
    sectionFirst: -35.1,
    sectionStep: 24.1,
    ribLength: 22,
    ribLift: 0.49,
    ribWidth: 0.7,
    dividerX: 12.7,
    dividerBottom: 29.7,
    dividerTop: 34.9,
    dividerLift: 0.5,
    dividerWidth: 0.8,
  },
  screw: {
    x: 57,
    y: 7,
    recess: 5.7,
    head: 3.8,
    headLift: 0.32,
    recessLift: 0.21,
    bitInner: 0.9,
    bitOuter: 1.35,
    bitPoints: 12,
    bitLift: 0.45,
    edge: 0.6,
  },
};
const POWER_LED = {
  x: 57,
  z: 94,
  width: 8,
  height: 3,
  radius: 1.4,
  lift: 0.85,
  edgeWidth: 0.65,
  glowLift: 1.1,
  glowWidth: 4.8,
  glowOpacity: 0.9,
  haloWidth: 10,
  haloOpacity: 0.25,
  off: [0.04, 0.005, 0.003, 1],
  on: [1, 0.025, 0.01, 1],
  glow: [1, 0.035, 0.01, 0],
};
const COLOR_ALPHA = 3,
  RGB_COMPONENTS = 3;
const LOADING_BACKGROUND = [0, 0, 0, 1];
const TIMELINE = {
  fadeIn: 0.4,
  cameraEnd: 5.6,
  powerStart: 4.35,
  powerTravel: 0.38,
  duration: 6.2,
  flashStart: 4.65,
  flashRise: 0.08,
  flashFall: 1.12,
};
const LABEL_FLASH = {
  tint: POWER_LED.on.slice(0, RGB_COMPONENTS),
  gain: 3,
  channelMax: 255,
  x: 0,
  y: PAL_CARTRIDGE.label.y,
  width: PAL_CARTRIDGE.label.innerWidth,
  height: PAL_CARTRIDGE.label.innerHeight,
  radius: PAL_CARTRIDGE.label.innerRadius,
  lift: 0.55,
  glowWidth: 3.2,
  glowOpacity: 0.7,
  haloWidth: 8,
  haloOpacity: 0.2,
};
const MILLISECONDS_PER_SECOND = 1000;
const CLIP_W = 3;
const INSERTION = { startBottom: 116, insertedBottom: 39.5, delay: 0.55, duration: 3.2 };
// Camera distances are artwork choices, not measured console dimensions.
const LOADING_CAMERA = {
  distance: 800,
  depthRange: 400,
  startYaw: -0.58,
  endYaw: 0.37,
  startElevation: 0.47,
  endElevation: 0.42,
  framingSteps: 64,
  startZoom: 0.84,
  endZoom: 1.2,
  anchorHeight: 36,
};
const FRAME_MARGIN = { minimum: 12, fraction: 0.025, maximumFraction: 0.25 };
// Nintendo's PAL specifications: width 200 mm, height 72 mm, depth 242 mm.
// The existing footprint already matches; normalize the complete case height.
const CONSOLE_HEIGHT = { base: 1, originalTop: POWER_SLIDER.gripTopY, height: 72, slotDeck: 56 };
export function consoleCaseHeight(y) {
  return (
    ((y - CONSOLE_HEIGHT.base) * CONSOLE_HEIGHT.height) /
    (CONSOLE_HEIGHT.originalTop - CONSOLE_HEIGHT.base)
  );
}
const EJECT_SMOOTH_FACTOR = 3;
// The cartridge engages the eject linkage only after reaching the slot deck.
// Return the key's offset in the original model coordinates, before height scaling.
export function ejectButtonOffset(cartridgeBottom) {
  const progress = Math.max(
    0,
    Math.min(
      1,
      (CONSOLE_HEIGHT.slotDeck - cartridgeBottom) /
        (CONSOLE_HEIGHT.slotDeck - INSERTION.insertedBottom),
    ),
  );
  const lift = progress * progress * (EJECT_SMOOTH_FACTOR - 2 * progress);
  return PAL_CONTROLS.ejectHeight * (lift - 1);
}
const MOTION = { STATIC: 0, POWER: 1, CARTRIDGE: 2, EJECT: 3 };
const VERTEX_LAYOUT = {
  position: 4,
  color: 4,
  uv: 2,
  side: 1,
  faceStride: 8,
  edgeStride: 9,
  decalStride: 6,
  faceFloats: 24,
  edgeFloats: 54,
  decalFloats: 36,
};
const EDGE_DEPTH_BIAS = 0.0013;
export function projectLoadingPoint(view, projected) {
  const w = 1 - view[2] / LOADING_CAMERA.distance;
  projected[0] = view[0] / w;
  projected[1] = view[1] / w;
  projected[2] = -view[2] / LOADING_CAMERA.depthRange / w;
  projected[CLIP_W] = w;
}
// Linear RGBA wireframe palette, shared with the loading caption.
export const WIREFRAME_COLORS = Object.freeze({
  edge: [0.06, 0.94, 0.008, 1],
  bright: [0.14, 1, 0.015, 1],
  dim: [0.035, 0.66, 0.005, 1],
  faint: [0.018, 0.35, 0.002, 1],
  top: [0.024, 0.062, 0.037, 1],
  side: [0.016, 0.04, 0.025, 1],
  front: [0.022, 0.049, 0.031, 1],
  inset: [0.006, 0.018, 0.01, 1],
  button: [0.032, 0.082, 0.049, 1],
  black: [0.006, 0.015, 0.009, 1],
  pin: [0.035, 0.11, 0.057, 1],
});
export function createLoadingAnimation(canvas) {
  let finished;
  const done = new Promise((resolve) => {
    finished = resolve;
  });
  let markInserted;
  const inserted = new Promise((resolve) => {
    markInserted = resolve;
  });
  let powerAllowed = false;
  let labelFlash = 0;
  canvas.dataset.phase = 'inserting';
  // Offline WebGL renderer. Real depth buffer; no view-dependent edge toggling.
  // Geometry in approximate millimetres, X width, Y up, Z toward front.

  const gl = canvas.getContext('webgl', {
    alpha: false,
    antialias: true,
    depth: true,
    preserveDrawingBuffer: true,
  });
  const ctx = gl ? null : canvas.getContext('2d', { alpha: false });
  const C = WIREFRAME_COLORS;
  const DURATION = TIMELINE.duration,
    reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let clock = reduced ? TIMELINE.powerStart : 0,
    playing = !reduced,
    last = performance.now(),
    W,
    H,
    framing,
    frameId = 0;
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)),
    smooth = (x) => {
      x = clamp(x);
      return x * x * (3 - 2 * x);
    },
    mix = (a, b, t) => a + (b - a) * t,
    V = (x, y, z) => [x, y, z];
  function shader(type, src) {
    let s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
    return s;
  }
  function program(v, f) {
    const p = gl.createProgram(),
      vs = shader(gl.VERTEX_SHADER, v),
      fs = shader(gl.FRAGMENT_SHADER, f);
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    return p;
  }
  const colorP = gl
    ? program(
        'attribute vec4 a;attribute vec4 c;varying vec4 col;void main(){gl_Position=vec4(a.xyz*a.w,a.w);col=c;}',
        'precision mediump float;varying vec4 col;void main(){gl_FragColor=col;}',
      )
    : null;
  const lineP = gl
    ? program(
        'attribute vec4 a;attribute vec4 c;attribute float d;varying vec4 col;varying float dist;void main(){gl_Position=vec4(a.xyz*a.w,a.w);col=c;dist=d;}',
        'precision mediump float;varying vec4 col;varying float dist;void main(){float x=abs(dist);float core=1.-smoothstep(.16,.52,x);float halo=.16*(1.-smoothstep(.26,1.,x));gl_FragColor=vec4(col.rgb,col.a*(core+halo));}',
      )
    : null;
  const texP = gl
    ? program(
        'attribute vec4 a;attribute vec2 uv;varying vec2 t;void main(){gl_Position=vec4(a.xyz*a.w,a.w);t=uv;}',
        'precision mediump float;uniform sampler2D tex;uniform float flash;uniform vec3 flashTint;uniform float flashGain;varying vec2 t;void main(){vec4 v=texture2D(tex,t);if(v.a<.02)discard;v.rgb=mix(v.rgb,flashTint,flash*min(1.,v.g*flashGain));gl_FragColor=v;}',
      )
    : null;
  const flashUniform = gl ? gl.getUniformLocation(texP, 'flash') : null;
  if (gl) {
    gl.useProgram(texP);
    gl.uniform3fv(gl.getUniformLocation(texP, 'flashTint'), LABEL_FLASH.tint);
    gl.uniform1f(gl.getUniformLocation(texP, 'flashGain'), LABEL_FLASH.gain);
  }
  // Persistent GPU upload buffers and cached attribute locations.
  function batch(program, stride, attributes) {
    if (!gl) return null;
    return {
      program,
      stride,
      buffer: gl.createBuffer(),
      size: 0,
      data: new Float32Array(0),
      attributes: attributes.map(([name, n, offset]) => [
        gl.getAttribLocation(program, name),
        n,
        offset,
      ]),
    };
  }
  const faceBatch = batch(colorP, VERTEX_LAYOUT.faceStride, [
    ['a', VERTEX_LAYOUT.position, 0],
    ['c', VERTEX_LAYOUT.color, VERTEX_LAYOUT.position],
  ]);
  const edgeBatch = batch(lineP, VERTEX_LAYOUT.edgeStride, [
    ['a', VERTEX_LAYOUT.position, 0],
    ['c', VERTEX_LAYOUT.color, VERTEX_LAYOUT.position],
    ['d', VERTEX_LAYOUT.side, VERTEX_LAYOUT.position + VERTEX_LAYOUT.color],
  ]);
  const decalBatch = batch(texP, VERTEX_LAYOUT.decalStride, [
    ['a', VERTEX_LAYOUT.position, 0],
    ['uv', VERTEX_LAYOUT.uv, VERTEX_LAYOUT.position],
  ]);
  function reserve(batch, count) {
    if (batch.data.length < count) batch.data = new Float32Array(count);
    return batch.data;
  }
  function submit(batch, count) {
    if (!count) return;
    gl.useProgram(batch.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, batch.buffer);
    if (batch.size < batch.data.byteLength) {
      batch.size = batch.data.byteLength;
      gl.bufferData(gl.ARRAY_BUFFER, batch.size, gl.DYNAMIC_DRAW);
    }
    gl.bufferSubData(
      gl.ARRAY_BUFFER,
      0,
      count === batch.data.length ? batch.data : batch.data.subarray(0, count),
    );
    for (const [location, n, offset] of batch.attributes) {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, n, gl.FLOAT, false, batch.stride * 4, offset * 4);
    }
    gl.drawArrays(gl.TRIANGLES, 0, count / batch.stride);
    for (const [location] of batch.attributes) gl.disableVertexAttribArray(location);
  }
  function texture(source) {
    if (!gl) {
      let c = document.createElement('canvas');
      c.width = source.width;
      c.height = source.height;
      let k = c.getContext('2d');
      k.drawImage(source, 0, 0);
      return { w: c.width, h: c.height, pixels: k.getImageData(0, 0, c.width, c.height).data };
    }
    let t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  const label = new Image();
  let labelTex = null;
  label.onload = () => {
    labelTex = texture(label);
    buildGeometry();
    draw();
  };
  label.src =
    'data:image/webp;base64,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';
  const texts = new Map();
  const brandTextures = new Map();
  function textTex(str, weight = 'normal', color = '#14e800') {
    let key = [str, weight, color].join('|');
    if (texts.has(key)) return texts.get(key);
    let c = document.createElement('canvas'),
      k = c.getContext('2d');
    k.font = `${weight} 64px Arial,sans-serif`;
    c.width = Math.ceil(k.measureText(str).width) + 12;
    c.height = 82;
    k.font = `${weight} 64px Arial,sans-serif`;
    k.fillStyle = color;
    k.textBaseline = 'middle';
    k.textAlign = 'center';
    k.fillText(str, c.width / 2, 41);
    let t = { tex: texture(c), aspect: c.width / c.height };
    texts.set(key, t);
    return t;
  }
  let faces = [],
    edges = [],
    decals = [],
    vertices = [];
  let ledColor, ledGlowColor, ledHaloColor, labelGlowColor, labelHaloColor;
  function mark() {
    return [faces.length, edges.length, decals.length];
  }
  function tagSince(start, group) {
    for (let i = start[0]; i < faces.length; i++) faces[i].group = group;
    for (let i = start[1]; i < edges.length; i++) edges[i].group = group;
    for (let i = start[2]; i < decals.length; i++) decals[i].group = group;
  }
  // The builders run once (and once again when the embedded label finishes loading).
  // Keep geometry in model coordinates; only the rigid part offsets and LED color change.
  function buildGeometry() {
    faces = [];
    edges = [];
    decals = [];
    vertices = [];
    consoleModel();
    const start = mark();
    cartridge();
    tagSince(start, MOTION.CARTRIDGE);
    const cache = new Map();
    function vertex(p, group) {
      const key = group + ':' + p.join(',');
      let v = cache.get(key);
      if (!v) {
        v = {
          x: p[0],
          y: p[1],
          z: p[2],
          group,
          view: new Float64Array(3),
          clip: new Float64Array(VERTEX_LAYOUT.position),
          screen: new Float64Array(VERTEX_LAYOUT.position),
        };
        cache.set(key, v);
        vertices.push(v);
      }
      return v;
    }
    for (const f of faces) for (let i = 0; i < 3; i++) f[i] = vertex(f[i], f.group || 0);
    for (const e of edges) for (let i = 0; i < 2; i++) e[i] = vertex(e[i], e.group || 0);
    for (const d of decals) d.p = d.p.map((p) => vertex(p, d.group || 0));
    if (gl) {
      reserve(faceBatch, faces.length * VERTEX_LAYOUT.faceFloats);
      reserve(edgeBatch, edges.length * VERTEX_LAYOUT.edgeFloats);
      reserve(decalBatch, VERTEX_LAYOUT.decalFloats);
    }
  }

  function tri(a, b, c, col) {
    faces.push([a, b, c, col]);
  }
  function poly(p, col) {
    for (let i = 1; i < p.length - 1; i++) tri(p[0], p[i], p[i + 1], col);
  }
  function line(a, b, col = C.edge, width = 0.85) {
    edges.push([a, b, col, width]);
  }
  function path(p, col = C.edge, width = 0.85, closed = false) {
    for (let i = 1; i < p.length; i++) line(p[i - 1], p[i], col, width);
    if (closed) line(p.at(-1), p[0], col, width);
  }
  function rr(cx, cz, w, d, r, n = 8) {
    let out = [];
    r = Math.min(r, w / 2 - 0.001, d / 2 - 0.001);
    for (let [x, z, a] of [
      [cx + w / 2 - r, cz - d / 2 + r, -90],
      [cx + w / 2 - r, cz + d / 2 - r, 0],
      [cx - w / 2 + r, cz + d / 2 - r, 90],
      [cx - w / 2 + r, cz - d / 2 + r, 180],
    ])
      for (let j = 0; j <= n; j++) {
        let q = ((a + (j * 90) / n) * Math.PI) / 180;
        out.push([x + r * Math.cos(q), z + r * Math.sin(q)]);
      }
    return out;
  }
  function ring(cx, z, w, d, r, y, n = 8) {
    return rr(cx, z, w, d, r, n).map(([x, z]) => V(x, typeof y === 'function' ? y(z) : y, z));
  }
  function bridge(a, b, col, mesh = 0) {
    for (let i = 0; i < a.length; i++) {
      let k = (i + 1) % a.length;
      poly([a[i], a[k], b[k], b[i]], col);
      if (mesh && i % mesh === 0) line(a[i], b[i], C.faint, 0.58);
    }
  }
  function loft(rings, col = C.top, mesh = 0, capTop = true, capBottom = true) {
    for (let j = 0; j < rings.length - 1; j++)
      bridge(rings[j], rings[j + 1], j % 2 ? C.side : C.front, mesh);
    if (capBottom) poly(rings[0], C.side);
    if (capTop) poly(rings.at(-1), col);
    for (let i = 0; i < rings.length; i++)
      path(
        rings[i],
        i === rings.length - 1 ? C.edge : i === 0 ? C.dim : C.faint,
        i === rings.length - 1 ? 0.95 : 0.65,
        true,
      );
  }
  function top(cx, z, w, d, r, y, col = C.inset, edge = C.dim, width = 0.8) {
    let p = ring(cx, z, w, d, r, y);
    poly(p, col);
    path(p, edge, width, true);
    return p;
  }
  function raised(cx, z, w, d, r, y, h, col = C.button) {
    let a = ring(cx, z, w, d, r, y),
      b = ring(cx, z, w, d, r, y + h * 0.28),
      c = ring(cx, z, w - 1.1, d - 1.1, Math.max(0.8, r - 0.5), y + h * 0.8),
      d1 = ring(cx, z, w - 2.5, d - 2.5, Math.max(0.6, r - 1), y + h);
    loft([a, b, c, d1], col, 0);
    path(c, C.dim, 0.6, true);
  }
  function front(cx, cy, w, h, r, z, col = C.inset, edge = C.dim, width = 0.8) {
    let p = rr(cx, cy, w, h, r).map(([x, y]) => V(x, y, z));
    poly(p, col);
    path(p, edge, width, true);
    return p;
  }
  function oval(cx, cy, z, w, h, col = C.inset, edge = C.dim) {
    let p = [];
    for (let i = 0; i < 32; i++) {
      let a = (i * Math.PI) / 16;
      p.push(V(cx + (Math.cos(a) * w) / 2, cy + (Math.sin(a) * h) / 2, z));
    }
    poly(p, col);
    path(p, edge, 0.65, true);
  }
  function topText(str, x, z, y, size = 4, weight = 'normal', color = '#14e800') {
    let a = textTex(str, weight, color),
      w = size * a.aspect,
      h = size;
    let f = typeof y === 'function' ? y : () => y;
    decals.push({
      tex: a.tex,
      p: [
        V(x - w / 2, f(z - h / 2), z - h / 2),
        V(x + w / 2, f(z - h / 2), z - h / 2),
        V(x + w / 2, f(z + h / 2), z + h / 2),
        V(x - w / 2, f(z + h / 2), z + h / 2),
      ],
    });
  }
  function topBrand(name, x, z, width) {
    const canvas = consoleBrandCanvas(name),
      height = (width * canvas.height) / canvas.width;
    if (!brandTextures.has(name)) brandTextures.set(name, texture(canvas));
    const tex = brandTextures.get(name);
    decals.push({
      tex,
      p: [
        V(x - width / 2, sy(z - height / 2) + PAL_PRINT.brandLift, z - height / 2),
        V(x + width / 2, sy(z - height / 2) + PAL_PRINT.brandLift, z - height / 2),
        V(x + width / 2, sy(z + height / 2) + PAL_PRINT.brandLift, z + height / 2),
        V(x - width / 2, sy(z + height / 2) + PAL_PRINT.brandLift, z + height / 2),
      ],
    });
  }
  const sy = (z) => 56 - Math.max(0, z - 65) * 0.105;
  const slotZ = -32;
  function consoleModel() {
    // Two-piece PAL shell with rounded corner radii, gentle front slope and stepped parting seam.
    let rings = [
      ring(0, 0, 185, 226, 11, 1),
      ring(0, 0, 194, 235, 13, 4),
      ring(0, 0, 198, 240, 14, 9),
      ring(0, 0, 200, 242, 15, 25),
      ring(0, 0, 199, 241, 14.7, 26.2),
      ring(0, 0, 200, 242, 15, 28),
      ring(0, 0, 200, 242, 15, 39),
      ring(0, 0, 198, 240, 14.5, (z) => sy(z) - 7),
      ring(0, 0, 193, 235, 13.5, (z) => sy(z) - 2),
      ring(0, 0, 186, 228, 12, sy),
    ];
    loft(rings, C.top, 0, false, true);
    path(rings[4], C.dim, 0.75, true);
    path(rings[6], C.edge, 0.8, true);
    // The slot is a genuine hole in both the shell and the control panel. No flap mesh exists.
    // Matching rounded-rectangle vertex order creates an annular top surface, not a solid cap.
    let shell = rings.at(-1),
      hole = ring(0, slotZ, 145, 31, 9, 56);
    bridge(shell, hole, C.top);
    let panel = ring(
        PAL_PANEL.x,
        PAL_PANEL.z,
        PAL_PANEL.width,
        PAL_PANEL.depth,
        PAL_PANEL.radius,
        PAL_PANEL.y,
      ),
      slotOuter = ring(0, slotZ, 145, 31, 9, 56.28),
      slotBevel = ring(0, slotZ, 139, 27, 6, 55.4),
      slotInner = ring(0, slotZ, 133, 23, 3, 54.6),
      slotFloor = ring(0, slotZ, 133, 23, 3, 29);
    bridge(panel, slotOuter, [0.018, 0.045, 0.028, 1]);
    path(panel, C.edge, 0.95, true);
    bridge(slotOuter, slotBevel, C.side);
    bridge(slotBevel, slotInner, C.inset);
    bridge(slotInner, slotFloor, C.inset);
    poly(slotFloor, C.black);
    path(slotOuter, C.bright, 1, true);
    path(slotBevel, C.dim, 0.7, true);
    path(slotInner, C.dim, 0.7, true);
    // Inner connector is seen only when it is not occluded by the cartridge.
    top(0, slotZ, 118, 7, 1.8, 29.3, C.button, C.dim, 0.7);
    for (let i = 0; i < 40; i++) {
      let x = -56 + (i * 112) / 39;
      line(V(x, 29.6, slotZ - 2.5), V(x, 29.6, slotZ + 2.5), C.dim, 0.45);
    }
    // Long sliding power plate and rear thumb ridge; the printed legend moves with it.
    for (const x of [-PAL_CONTROLS.x, PAL_CONTROLS.x]) {
      top(
        x,
        PAL_CONTROLS.z,
        PAL_CONTROLS.frameWidth,
        PAL_CONTROLS.frameDepth,
        PAL_CONTROLS.frameRadius,
        PAL_CONTROLS.frameY,
        C.button,
        C.edge,
        PAL_CONTROLS.edgeWidth,
      );
      top(
        x,
        PAL_CONTROLS.z,
        PAL_CONTROLS.insetWidth,
        PAL_CONTROLS.insetDepth,
        PAL_CONTROLS.insetRadius,
        PAL_CONTROLS.insetY,
        C.inset,
        C.dim,
        PAL_CONTROLS.insetEdgeWidth,
      );
    }
    const start = mark();
    raised(
      -PAL_CONTROLS.x,
      POWER_SLIDER.z,
      POWER_SLIDER.width,
      POWER_SLIDER.depth,
      POWER_SLIDER.radius,
      POWER_SLIDER.y,
      POWER_SLIDER.height,
    );
    loft(
      [
        ring(
          -PAL_CONTROLS.x,
          POWER_SLIDER.gripZ,
          POWER_SLIDER.width,
          POWER_SLIDER.gripDepth,
          POWER_SLIDER.gripRadius,
          POWER_SLIDER.gripY,
        ),
        ring(
          -PAL_CONTROLS.x,
          POWER_SLIDER.gripZ,
          POWER_SLIDER.width,
          POWER_SLIDER.gripShoulderDepth,
          POWER_SLIDER.gripShoulderRadius,
          POWER_SLIDER.gripShoulderY,
        ),
        ring(
          -PAL_CONTROLS.x,
          POWER_SLIDER.gripTopZ,
          POWER_SLIDER.gripTopWidth,
          POWER_SLIDER.gripTopDepth,
          POWER_SLIDER.gripTopRadius,
          POWER_SLIDER.gripTopY,
        ),
      ],
      C.button,
    );
    topText(
      'POWER',
      -PAL_CONTROLS.x,
      PAL_PRINT.power.z,
      PAL_PRINT.power.y,
      PAL_PRINT.power.height,
      'bold',
    );
    tagSince(start, MOTION.POWER);
    top(
      0,
      PAL_CONTROLS.z,
      PAL_CONTROLS.ejectWidth,
      PAL_CONTROLS.ejectDepth,
      PAL_CONTROLS.ejectRadius,
      PAL_CONTROLS.frameY,
      C.inset,
      C.dim,
    );
    const ejectStart = mark();
    raised(
      0,
      PAL_CONTROLS.z,
      PAL_CONTROLS.ejectFaceWidth,
      PAL_CONTROLS.ejectFaceDepth,
      PAL_CONTROLS.ejectFaceRadius,
      PAL_CONTROLS.ejectY,
      PAL_CONTROLS.ejectHeight,
    );
    topText('EJECT', 0, PAL_PRINT.eject.z, PAL_PRINT.eject.y, PAL_PRINT.eject.height, 'bold');
    tagSince(ejectStart, MOTION.EJECT);
    raised(
      PAL_CONTROLS.x,
      PAL_CONTROLS.z,
      PAL_CONTROLS.resetWidth,
      PAL_CONTROLS.resetDepth,
      PAL_CONTROLS.resetRadius,
      PAL_CONTROLS.resetY,
      PAL_CONTROLS.resetHeight,
    );
    topText(
      'RESET',
      PAL_CONTROLS.x,
      PAL_PRINT.reset.z,
      PAL_PRINT.reset.y,
      PAL_PRINT.reset.height,
      'bold',
    );
    const marks = PAL_PRINT.onOff;
    for (const [word, z] of [
      ['ON', marks.onZ],
      ['OFF', marks.offZ],
    ]) {
      topText(word, marks.x, z, marks.y, marks.height, 'bold');
      path(
        ring(marks.circleX, z, marks.circleWidth, marks.circleDepth, marks.circleRadius, marks.y),
        C.edge,
        marks.edgeWidth,
        true,
      );
    }
    // Case panel boundaries, four-lobed PAL emblem, authentic front branding.
    for (let s of [-1, 1]) {
      path([V(s * 73, 56.3, -106), V(s * 73, 56.15, -114)], C.dim, 0.7);
      path([V(s * 74, 56.2, 68), V(s * 74, sy(110) + 0.15, 110)], C.dim, 0.7);
    }
    let em = ring(64, -81, 31, 23, 11, 56.38);
    path(em, C.dim, 0.65, true);
    for (let [x, z, ang] of [
      [59, -85, -0.4],
      [70, -82, 0.4],
      [57, -75, 0.4],
      [68, -72, -0.4],
    ]) {
      let p = [];
      for (let i = 0; i < 28; i++) {
        let a = (i * Math.PI) / 14,
          u = 4.8 * Math.cos(a),
          v = 2.9 * Math.sin(a);
        p.push(
          V(
            x + u * Math.cos(ang) - v * Math.sin(ang),
            56.42,
            z + u * Math.sin(ang) + v * Math.cos(ang),
          ),
        );
      }
      path(p, C.dim, 0.75, true);
    }
    for (const name of ['nintendo', 'snes']) {
      const placement = PAL_PRINT[name];
      topBrand(name, placement.x, placement.z, placement.width);
    }
    topText(
      'POWER',
      POWER_LED.x,
      PAL_PRINT.ledCaptionZ,
      (z) => sy(z) + PAL_PRINT.brandLift,
      PAL_PRINT.ledCaptionHeight,
      'bold',
    );
    top(57, 94, 13, 6, 2.5, sy(94) + 0.65, C.inset, C.dim, 0.8);
    ledColor = POWER_LED.off.slice();
    ledGlowColor = POWER_LED.glow.slice();
    ledHaloColor = POWER_LED.glow.slice();
    top(
      POWER_LED.x,
      POWER_LED.z,
      POWER_LED.width,
      POWER_LED.height,
      POWER_LED.radius,
      sy(POWER_LED.z) + POWER_LED.lift,
      ledColor,
      C.dim,
      POWER_LED.edgeWidth,
    );
    const glowY = sy(POWER_LED.z) + POWER_LED.glowLift;
    line(
      V(POWER_LED.x - POWER_LED.width / 2, glowY, POWER_LED.z),
      V(POWER_LED.x + POWER_LED.width / 2, glowY, POWER_LED.z),
      ledHaloColor,
      POWER_LED.haloWidth,
    );
    line(
      V(POWER_LED.x - POWER_LED.width / 2, glowY, POWER_LED.z),
      V(POWER_LED.x + POWER_LED.width / 2, glowY, POWER_LED.z),
      ledGlowColor,
      POWER_LED.glowWidth,
    );
    // Front I/O fascia and connector detail: seven sockets, divider, lip and numbering circles.
    front(0, 20, 165, 24, 11.9, 122.32, C.front, C.dim, 0.85);
    for (let s of [-1, 1]) {
      let x = s * 43;
      front(x, 20, 44, 13, 6, 122.6, C.black, C.edge, 0.8);
      front(x, 20, 40, 10.5, 4.7, 122.85, C.button, C.dim, 0.75);
      front(x, 20, 35.5, 7.9, 3.5, 123.05, C.black, C.dim, 0.7);
      for (let i = 0; i < 7; i++) {
        let k = x + (i - 3) * 4.6;
        oval(k, 20, 123.3, 3.1, 3.8, C.inset, C.dim);
      }
      line(V(x - 3.8, 16.4, 123.35), V(x - 3.8, 23.6, 123.35), C.edge, 0.7);
      let q = textTex(String(s < 0 ? 1 : 2), 'normal', '#0ec600');
      oval(s * 73, 20, 122.7, 8, 8, C.front, C.dim);
      decals.push({
        tex: q.tex,
        p: [
          V(s * 73 - 2, 23, 123.1),
          V(s * 73 + 2, 23, 123.1),
          V(s * 73 + 2, 17, 123.1),
          V(s * 73 - 2, 17, 123.1),
        ],
      });
    }
    // Real surface details on both sides, depth-tested throughout rotation.
    for (let s of [-1, 1]) {
      for (let i = 0; i < 9; i++) {
        let z = -78 + i * 6.4;
        let p = [
          V(s * 100.12, 12, z),
          V(s * 100.12, 24, z),
          V(s * 100.12, 24, z + 2.2),
          V(s * 100.12, 12, z + 2.2),
        ];
        poly(p, C.inset);
        path(p, C.faint, 0.55, true);
      }
    }
  }
  // Cartridge front silhouette: six rounded side notches visible in the original photo.
  const outlineRight = [];
  function R(x, y) {
    outlineRight.push([x, y]);
  }
  R(59.5, 0);
  R(61.8, 0.5);
  R(63, 1.8);
  R(63.5, 3.8);
  R(PAL_CARTRIDGE.halfWidth, PAL_CARTRIDGE.notch.sideStart);
  for (let i = 0; i < PAL_CARTRIDGE.notch.count; i++) {
    const base = PAL_CARTRIDGE.notch.first + i * PAL_CARTRIDGE.notch.step;
    for (let j = 0; j <= PAL_CARTRIDGE.notch.samples; j++) {
      const t = j / PAL_CARTRIDGE.notch.samples;
      R(
        PAL_CARTRIDGE.halfWidth - PAL_CARTRIDGE.notch.depth * Math.sin(Math.PI * t) ** 2,
        base + PAL_CARTRIDGE.notch.height * t,
      );
    }
  }
  R(63.5, 87.6);
  R(63.1, 89.3);
  R(62, 90.6);
  R(60.1, 91.6);
  R(57.8, 92);
  function cartridge() {
    const bottom = 0,
      z = slotZ;
    const cartRing = (zz, inset) => {
      let p = outlineRight.map(([x, y]) =>
        V(
          x - inset,
          bottom + mix(inset, PAL_CARTRIDGE.height - inset, y / PAL_CARTRIDGE.height),
          zz,
        ),
      );
      return p.concat(
        p
          .slice()
          .reverse()
          .map((v) => V(-v[0], v[1], v[2])),
      );
    };
    let b = cartRing(z - 9.75, 0.85),
      bb = cartRing(z - 8.7, 0),
      mid = cartRing(z, 0),
      ff = cartRing(z + 8.7, 0),
      f = cartRing(z + 9.75, 0.85);
    bridge(b, bb, C.side);
    bridge(bb, mid, C.side);
    bridge(mid, ff, C.side);
    bridge(ff, f, C.front);
    // Exact front/back caps made of horizontal strips, preserving scalloped concavities.
    const cap = (p) => {
      let n = outlineRight.length;
      for (let i = 0; i < n - 1; i++)
        poly([p[i], p[i + 1], p[2 * n - 2 - i], p[2 * n - 1 - i]], C.front);
    };
    cap(b);
    cap(f);
    for (let [p, col, w] of [
      [b, C.dim, 0.65],
      [bb, C.dim, 0.75],
      [mid, C.faint, 0.55],
      [ff, C.edge, 0.85],
      [f, C.bright, 1.05],
    ])
      path(p, col, w, true);
    // Narrow bevel and seam lines around the original molded shell.
    // Continuous bevel contours only; no artificial crossbars.
    let FZ = z + 9.75;
    const P = (x, y, offset = 0.3) => V(x, bottom + y, FZ + offset);
    const FR = (cx, cy, w, h, r, offset, fill, edge = C.dim, lw = 0.8) =>
      front(cx, bottom + cy, w, h, r, FZ + offset, fill, edge, lw);
    // The label proportions follow the photographed sticker and its molded recess.
    const labelShape = PAL_CARTRIDGE.label;
    FR(
      0,
      labelShape.y,
      labelShape.outerWidth,
      labelShape.outerHeight,
      labelShape.outerRadius,
      labelShape.outerLift,
      C.button,
      C.edge,
      labelShape.outerEdge,
    );
    FR(
      0,
      labelShape.y,
      labelShape.innerWidth,
      labelShape.innerHeight,
      labelShape.innerRadius,
      labelShape.innerLift,
      C.black,
      C.dim,
      labelShape.innerEdge,
    );
    if (labelTex) {
      const left = -labelShape.imageWidth / 2,
        right = -left;
      const top = labelShape.y + labelShape.imageHeight / 2,
        bottom = labelShape.y - labelShape.imageHeight / 2;
      decals.push({
        tex: labelTex,
        p: [
          P(left, top, labelShape.imageLift),
          P(right, top, labelShape.imageLift),
          P(right, bottom, labelShape.imageLift),
          P(left, bottom, labelShape.imageLift),
        ],
      });
    }
    labelGlowColor = POWER_LED.glow.slice();
    labelHaloColor = POWER_LED.glow.slice();
    const labelOutline = rr(
      LABEL_FLASH.x,
      LABEL_FLASH.y,
      LABEL_FLASH.width,
      LABEL_FLASH.height,
      LABEL_FLASH.radius,
    ).map(([x, y]) => P(x, y, LABEL_FLASH.lift));
    path(labelOutline, labelHaloColor, LABEL_FLASH.haloWidth, true);
    path(labelOutline, labelGlowColor, LABEL_FLASH.glowWidth, true);
    // Molded vertical separation lines and top panel lip from the PAL cartridge photograph.
    for (let x of [-44, 44]) {
      path([P(x, 91.1), P(x, 87.5)], C.edge, 0.85);
      path([P(x, 46.7), P(x, 0.85)], C.edge, 0.85);
      path(
        [P(x + (x < 0 ? -0.65 : 0.65), 46.7), P(x + (x < 0 ? -0.65 : 0.65), 0.85)],
        C.faint,
        0.55,
      );
    }
    path([P(-61, 87.8), P(-45, 87.8)], C.dim, 0.65);
    path([P(45, 87.8), P(61, 87.8)], C.dim, 0.65);
    // A shallow capsule pocket, six fine ribs and three separated gripping sections.
    const grip = PAL_CARTRIDGE.grip;
    FR(
      0,
      grip.y,
      grip.outerWidth,
      grip.outerHeight,
      grip.outerRadius,
      grip.outerLift,
      C.button,
      C.edge,
    );
    FR(
      0,
      grip.y,
      grip.innerWidth,
      grip.innerHeight,
      grip.innerRadius,
      grip.innerLift,
      C.inset,
      C.dim,
    );
    for (let section = 0; section < grip.sections; section++)
      for (let rib = 0; rib < grip.ribs; rib++) {
        const x = grip.sectionFirst + section * grip.sectionStep,
          y = grip.ribFirst + rib * grip.ribStep;
        line(P(x, y, grip.ribLift), P(x + grip.ribLength, y, grip.ribLift), C.dim, grip.ribWidth);
      }
    for (const x of [-grip.dividerX, grip.dividerX])
      line(
        P(x, grip.dividerBottom, grip.dividerLift),
        P(x, grip.dividerTop, grip.dividerLift),
        C.dim,
        grip.dividerWidth,
      );
    // Smaller gamebit heads sit inside the two unchanged circular recesses.
    const screw = PAL_CARTRIDGE.screw;
    for (const x of [-screw.x, screw.x]) {
      oval(x, bottom + screw.y, FZ + screw.recessLift, screw.recess, screw.recess, C.inset, C.edge);
      oval(x, bottom + screw.y, FZ + screw.headLift, screw.head, screw.head, C.button, C.dim);
      const shape = [];
      for (let i = 0; i < screw.bitPoints; i++) {
        const angle = (i * Math.PI) / (screw.bitPoints / 2),
          radius = i % 2 ? screw.bitInner : screw.bitOuter;
        shape.push(
          P(x + radius * Math.cos(angle), screw.y + radius * Math.sin(angle), screw.bitLift),
        );
      }
      poly(shape, C.inset);
      path(shape, C.dim, screw.edge, true);
    }
    // Flat molded cartridge face: no decorative surface grid.
    // Molded back label pocket and rear seam (also real geometry).
    front(0, bottom + 64, 95, 38, 4, z - 10.02, C.side, C.dim, 0.8);
  }
  let c, s, ce, se;
  const deckLift = consoleCaseHeight(CONSOLE_HEIGHT.slotDeck) - CONSOLE_HEIGHT.slotDeck;
  function orientView(progress) {
    const yaw = mix(LOADING_CAMERA.startYaw, LOADING_CAMERA.endYaw, progress),
      elevation = mix(LOADING_CAMERA.startElevation, LOADING_CAMERA.endElevation, progress);
    c = Math.cos(yaw);
    s = Math.sin(yaw);
    ce = Math.cos(elevation);
    se = Math.sin(elevation);
  }
  const anchorY =
    (-LOADING_CAMERA.anchorHeight * Math.cos(LOADING_CAMERA.endElevation)) /
    (1 -
      (LOADING_CAMERA.anchorHeight * Math.sin(LOADING_CAMERA.endElevation)) /
        LOADING_CAMERA.distance);
  function viewPose(time, still = false) {
    const progress = still ? 1 : smooth(time / TIMELINE.cameraEnd);
    orientView(progress);
    const bottom =
      mix(
        INSERTION.startBottom,
        INSERTION.insertedBottom,
        smooth((time - INSERTION.delay) / INSERTION.duration),
      ) + deckLift;
    return {
      zoom: mix(LOADING_CAMERA.startZoom, LOADING_CAMERA.endZoom, progress),
      bottom,
      eject: ejectButtonOffset(bottom - deckLift),
      power: smooth((time - TIMELINE.powerStart) / TIMELINE.powerTravel),
    };
  }
  function placeVertex(v, bottom, power, eject) {
    const y =
        v.group === MOTION.CARTRIDGE
          ? v.y + bottom
          : consoleCaseHeight(v.y + (v.group === MOTION.EJECT ? eject : 0)),
      z = v.z - (v.group === MOTION.POWER ? POWER_SLIDER.travel * power : 0),
      X = v.x * c - z * s,
      Z = v.x * s + z * c;
    v.view[0] = X;
    v.view[1] = -y * ce + Z * se;
    v.view[2] = y * se + Z * ce;
    projectLoadingPoint(v.view, v.clip);
  }
  function frameMotion() {
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;
    // Fit the actual combined turn, insertion and zoom, rather than impossible
    // combinations of their extremes. The padding covers sampling and line glow.
    for (let step = 0; step <= LOADING_CAMERA.framingSteps; step++) {
      const pose = viewPose((DURATION * step) / LOADING_CAMERA.framingSteps);
      for (const v of vertices) {
        placeVertex(v, pose.bottom, pose.power, pose.eject);
        const x = v.clip[0] * pose.zoom,
          y = (v.clip[1] - anchorY) * pose.zoom;
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
    }
    const margin = Math.min(
      Math.max(FRAME_MARGIN.minimum, Math.min(W, H) * FRAME_MARGIN.fraction),
      Math.min(W, H) * FRAME_MARGIN.maximumFraction,
    );
    return {
      cx: (minX + maxX) / 2,
      cy: (minY + maxY) / 2,
      scale: Math.min((W - 2 * margin) / (maxX - minX), (H - 2 * margin) / (maxY - minY)),
    };
  }
  // Keep framing fixed while the original turn and anchored zoom run inside it.
  function updateView() {
    const power = smooth((clock - TIMELINE.powerStart) / TIMELINE.powerTravel);
    labelFlash = reduced
      ? 0
      : smooth((clock - TIMELINE.flashStart) / TIMELINE.flashRise) *
        (1 - smooth((clock - TIMELINE.flashStart - TIMELINE.flashRise) / TIMELINE.flashFall));
    canvas.dataset.labelFlash = labelFlash > 0 ? 'active' : 'off';
    for (let channel = 0; channel < RGB_COMPONENTS; channel++) {
      ledColor[channel] = mix(POWER_LED.off[channel], POWER_LED.on[channel], power);
    }
    ledGlowColor[COLOR_ALPHA] = POWER_LED.glowOpacity * power;
    ledHaloColor[COLOR_ALPHA] = POWER_LED.haloOpacity * power;
    labelGlowColor[COLOR_ALPHA] = LABEL_FLASH.glowOpacity * labelFlash;
    labelHaloColor[COLOR_ALPHA] = LABEL_FLASH.haloOpacity * labelFlash;
    framing ??= frameMotion();
    const pose = viewPose(clock, reduced);
    const { cx, cy, scale } = framing;
    for (const v of vertices) placeVertex(v, pose.bottom, power, pose.eject);
    const sx = (scale * 2) / W,
      sy = (scale * 2) / H,
      hw = canvas.width / 2,
      hh = canvas.height / 2;
    for (const v of vertices) {
      const p = v.clip;
      p[0] = (p[0] * pose.zoom - cx) * sx;
      p[1] = -((p[1] - anchorY) * pose.zoom - cy) * sy;
      if (!gl) {
        v.screen[0] = (p[0] + 1) * hw;
        v.screen[1] = (1 - p[1]) * hh;
        v.screen[2] = p[2];
        v.screen[CLIP_W] = p[CLIP_W];
      }
    }
  }
  const UV = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
    QUAD = [0, 1, 2, 0, 2, 3],
    RIBBON = [0, 1, 2, 2, 1, 3];
  function draw() {
    if (!W || !vertices.length) return;
    canvas.style.opacity = reduced ? 1 : smooth(clock / TIMELINE.fadeIn);
    updateView();
    if (!gl) {
      softwareDraw();
      return;
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(...LOADING_BACKGROUND);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1, 1);
    let a = faceBatch.data,
      n = 0;
    for (const f of faces) {
      const col = f[3];
      for (let i = 0; i < 3; i++) {
        const p = f[i].clip;
        a[n++] = p[0];
        a[n++] = p[1];
        a[n++] = p[2];
        a[n++] = p[CLIP_W];
        a[n++] = col[0];
        a[n++] = col[1];
        a[n++] = col[2];
        a[n++] = col[3];
      }
    }
    submit(faceBatch, n);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    // Decals and glowing ribbons share the geometry depth buffer.
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.activeTexture(gl.TEXTURE0);
    for (const d of decals) {
      a = decalBatch.data;
      n = 0;
      for (const i of QUAD) {
        const p = d.p[i].clip;
        a[n++] = p[0];
        a[n++] = p[1];
        a[n++] = p[2];
        a[n++] = p[CLIP_W];
        a[n++] = UV[i][0];
        a[n++] = UV[i][1];
      }
      gl.useProgram(texP);
      gl.uniform1f(flashUniform, d.tex === labelTex ? labelFlash : 0);
      gl.bindTexture(gl.TEXTURE_2D, d.tex);
      submit(decalBatch, n);
    }
    gl.depthMask(false);
    a = edgeBatch.data;
    n = 0;
    for (const [v1, v2, col, width] of edges) {
      const p = v1.clip,
        q = v2.clip,
        dx = ((q[0] - p[0]) * W) / 2,
        dy = ((q[1] - p[1]) * H) / 2,
        len = Math.hypot(dx, dy);
      if (len < 0.0001) continue;
      const rad = 2.25 * width,
        ox = ((-dy / len) * rad * 2) / W,
        oy = ((dx / len) * rad * 2) / H;
      for (const i of RIBBON) {
        const v = i < 2 ? p : q,
          sign = i % 2 ? -1 : 1;
        a[n++] = v[0] + sign * ox;
        a[n++] = v[1] + sign * oy;
        a[n++] = v[2] - EDGE_DEPTH_BIAS;
        a[n++] = v[CLIP_W];
        a[n++] = col[0];
        a[n++] = col[1];
        a[n++] = col[2];
        a[n++] = col[3];
        a[n++] = sign;
      }
    }
    submit(edgeBatch, n);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  // Software rasterizer for browsers with WebGL disabled. Same mesh and per-pixel occlusion.
  let swImage = null,
    swDepth = null,
    swColor = null;
  const littleEndian = new Uint8Array(Uint32Array.of(1).buffer)[0] === 1;
  const pack = (r, g, b) =>
    littleEndian ? (255 << 24) | (b << 16) | (g << 8) | r : (r << 24) | (g << 16) | (b << 8) | 255;
  const backgroundPixel = pack(0, 0, 0);
  function bilinear(p, j, k, l, m, fx, fy) {
    return mix(mix(p[j], p[k], fx), mix(p[l], p[m], fx), fy);
  }
  function softwareDraw() {
    const w = canvas.width,
      h = canvas.height;
    if (!w || !h) return;
    if (!swImage || swImage.width !== w || swImage.height !== h) {
      swImage = ctx.createImageData(w, h);
      swDepth = new Float32Array(w * h);
      swColor = new Uint32Array(swImage.data.buffer);
    }
    const data = swImage.data;
    swDepth.fill(1);
    swColor.fill(backgroundPixel);
    const sp = (v) => v.screen;
    const blend = (i, r, g, b, a) => {
      let j = i * 4;
      if (a >= 0.999) {
        data[j] = r;
        data[j + 1] = g;
        data[j + 2] = b;
      } else {
        data[j] += a * (r - data[j]);
        data[j + 1] += a * (g - data[j + 1]);
        data[j + 2] += a * (b - data[j + 2]);
      }
    };
    function raster(A, B, C, col, tex, uv, flash = 0) {
      const x0 = A[0],
        y0 = A[1],
        x1 = B[0],
        y1 = B[1],
        x2 = C[0],
        y2 = C[1];
      const dx1 = x1 - x0,
        dy1 = y1 - y0,
        dx2 = x2 - x0,
        dy2 = y2 - y0,
        det = dx1 * dy2 - dy1 * dx2;
      if (Math.abs(det) < 0.00001) return;
      const minx = Math.max(0, Math.floor(Math.min(x0, x1, x2))),
        maxx = Math.min(w - 1, Math.ceil(Math.max(x0, x1, x2))),
        miny = Math.max(0, Math.floor(Math.min(y0, y1, y2))),
        maxy = Math.min(h - 1, Math.ceil(Math.max(y0, y1, y2)));
      const ustep = dy2 / det,
        vstep = -dy1 / det,
        uy = -dx2 / det,
        vy = dx1 / det,
        z1 = B[2] - A[2],
        z2 = C[2] - A[2];
      const cr = col ? Math.round(col[0] * 255) : 0,
        cg = col ? Math.round(col[1] * 255) : 0,
        cb = col ? Math.round(col[2] * 255) : 0;
      const packed = pack(cr, cg, cb);
      // Match WebGL's perspective-correct UV interpolation, not screen-linear UVs.
      const invA = 1 / A[CLIP_W],
        invB = 1 / B[CLIP_W],
        invC = 1 / C[CLIP_W];
      const u0 = tex ? uv[0][0] * invA : 0,
        ud1 = tex ? uv[1][0] * invB - u0 : 0,
        ud2 = tex ? uv[2][0] * invC - u0 : 0,
        v0 = tex ? uv[0][1] * invA : 0,
        vd1 = tex ? uv[1][1] * invB - v0 : 0,
        vd2 = tex ? uv[2][1] * invC - v0 : 0;
      // Clip each scanline to the triangle before visiting pixels; keep the original
      // barycentric coverage test for exact edge behavior and depth interpolation.
      const sumStep = ustep + vstep,
        span = maxx - minx,
        eps = 1e-6;
      const invU = ustep === 0 ? 0 : 1 / ustep,
        invV = vstep === 0 ? 0 : 1 / vstep,
        invSum = sumStep === 0 ? 0 : 1 / sumStep;
      for (let y = miny; y <= maxy; y++) {
        let u = (minx + 0.5 - x0) * ustep + (y + 0.5 - y0) * uy,
          v = (minx + 0.5 - x0) * vstep + (y + 0.5 - y0) * vy,
          lo = 0,
          hi = span;
        if (ustep > 0) lo = Math.max(lo, (-eps - u) * invU);
        else if (ustep < 0) hi = Math.min(hi, (-eps - u) * invU);
        else if (u < -eps) continue;
        if (vstep > 0) lo = Math.max(lo, (-eps - v) * invV);
        else if (vstep < 0) hi = Math.min(hi, (-eps - v) * invV);
        else if (v < -eps) continue;
        if (sumStep > 0) hi = Math.min(hi, (1 + eps - u - v) * invSum);
        else if (sumStep < 0) lo = Math.max(lo, (1 + eps - u - v) * invSum);
        else if (u + v > 1 + eps) continue;
        const start = Math.max(0, Math.floor(lo)),
          end = Math.min(span, Math.ceil(hi));
        if (start > end) continue;
        u += start * ustep;
        v += start * vstep;
        let i = y * w + minx + start;
        // Separate the opaque and textured spans so the common path is branch-free.
        if (!tex) {
          for (let x = start; x <= end; x++, i++, u += ustep, v += vstep) {
            if (u < -eps || v < -eps || u + v > 1 + eps) continue;
            const z = A[2] + u * z1 + v * z2;
            if (z <= swDepth[i] + 0.000003) {
              swColor[i] = packed;
              swDepth[i] = z;
            }
          }
        } else {
          for (let x = start; x <= end; x++, i++, u += ustep, v += vstep) {
            if (u < -eps || v < -eps || u + v > 1 + eps) continue;
            const z = A[2] + u * z1 + v * z2;
            if (z > swDepth[i] + 0.000003) continue;
            const reciprocalW = invA + u * (invB - invA) + v * (invC - invA);
            let U = (u0 + u * ud1 + v * ud2) / reciprocalW,
              Vv = (v0 + u * vd1 + v * vd2) / reciprocalW;
            let sx = clamp(U * tex.w - 0.5, 0, tex.w - 1),
              sy = clamp(Vv * tex.h - 0.5, 0, tex.h - 1),
              ix = Math.floor(sx),
              iy = Math.floor(sy),
              fx = sx - ix,
              fy = sy - iy,
              ix2 = Math.min(tex.w - 1, ix + 1),
              iy2 = Math.min(tex.h - 1, iy + 1),
              j = (iy * tex.w + ix) * 4,
              k = (iy * tex.w + ix2) * 4,
              l = (iy2 * tex.w + ix) * 4,
              m = (iy2 * tex.w + ix2) * 4;
            const p = tex.pixels,
              alpha = bilinear(p, j + 3, k + 3, l + 3, m + 3, fx, fy) / 255;
            if (alpha < 0.02) continue;
            const green = bilinear(p, j + 1, k + 1, l + 1, m + 1, fx, fy);
            const strength =
              flash * Math.min(1, (green / LABEL_FLASH.channelMax) * LABEL_FLASH.gain);
            blend(
              i,
              mix(
                bilinear(p, j, k, l, m, fx, fy),
                LABEL_FLASH.tint[0] * LABEL_FLASH.channelMax,
                strength,
              ),
              mix(green, LABEL_FLASH.tint[1] * LABEL_FLASH.channelMax, strength),
              mix(
                bilinear(p, j + 2, k + 2, l + 2, m + 2, fx, fy),
                LABEL_FLASH.tint[2] * LABEL_FLASH.channelMax,
                strength,
              ),
              alpha,
            );
            swDepth[i] = z;
          }
        }
      }
    }
    for (let [a, b, c, col] of faces) raster(sp(a), sp(b), sp(c), col, null, null);
    const uv = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ];
    for (let d of decals) {
      let p = d.p.map(sp);
      for (let ids of [
        [0, 1, 2],
        [0, 2, 3],
      ])
        raster(
          p[ids[0]],
          p[ids[1]],
          p[ids[2]],
          null,
          d.tex,
          ids.map((i) => uv[i]),
          d.tex === labelTex ? labelFlash : 0,
        );
    }
    // Pixel-wise visibility along each segment, with subpixel coverage and a very small halo.
    const lineScale = w / W;
    for (let [a, b, col, width] of edges) {
      let p = sp(a),
        q = sp(b),
        dx = q[0] - p[0],
        dy = q[1] - p[1],
        len2 = dx * dx + dy * dy;
      if (len2 < 0.000001) continue;
      let r = Math.max(1.25, 2.25 * width * lineScale),
        r2 = r * r,
        z0 = p[2],
        dz = q[2] - p[2],
        red = col[0] * 255,
        green = col[1] * 255,
        blue = col[2] * 255;
      let horizontal = Math.abs(dx) >= Math.abs(dy),
        a0 = horizontal ? p[0] : p[1],
        a1 = horizontal ? q[0] : q[1],
        b0 = horizontal ? p[1] : p[0],
        b1 = horizontal ? q[1] : q[0],
        maxA = horizontal ? w : h,
        maxB = horizontal ? h : w,
        da = a1 - a0;
      const endA = Math.min(maxA - 1, Math.ceil(Math.max(a0, a1) + r));
      for (let aa = Math.max(0, Math.floor(Math.min(a0, a1) - r)); aa <= endA; aa++) {
        let bb = b0 + clamp((aa + 0.5 - a0) / da) * (b1 - b0),
          endB = Math.min(maxB - 1, Math.ceil(bb + r * 1.5));
        for (let ib = Math.max(0, Math.floor(bb - r * 1.5)); ib <= endB; ib++) {
          let x = horizontal ? aa : ib,
            y = horizontal ? ib : aa,
            t = clamp(((x + 0.5 - p[0]) * dx + (y + 0.5 - p[1]) * dy) / len2),
            ex = x + 0.5 - p[0] - t * dx,
            ey = y + 0.5 - p[1] - t * dy,
            d2 = ex * ex + ey * ey,
            i = y * w + x;
          if (d2 > r2) continue;
          let z = z0 + dz * t;
          let visibility = 1 - smooth((z - swDepth[i] - 0.00085) / 0.00115);
          if (visibility <= 0) continue;
          const dist = Math.sqrt(d2);
          let core = 1 - smooth((dist / r - 0.16) / 0.36),
            halo = 0.16 * (1 - smooth((dist / r - 0.26) / 0.74));
          blend(i, red, green, blue, Math.min(1, (core + halo) * col[3] * visibility));
        }
      }
    }
    ctx.putImageData(swImage, 0, 0);
  }

  // Render only on demand when paused or finished. Use elapsed wall time while playing.
  function resize() {
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    framing = undefined;
    const dpr = gl ? Math.min(2, devicePixelRatio || 1) : Math.min(1, 1050 / W, 800 / H);
    canvas.width = Math.max(1, Math.round(W * dpr));
    canvas.height = Math.max(1, Math.round(H * dpr));
    draw();
  }
  function schedule() {
    if (playing && !frameId) frameId = requestAnimationFrame(frame);
  }
  function frame(now) {
    frameId = 0;
    if (!playing) return;
    const limit = powerAllowed ? DURATION : TIMELINE.powerStart;
    clock = Math.min(limit, clock + Math.max(0, (now - last) / MILLISECONDS_PER_SECOND));
    last = now;
    if (clock >= TIMELINE.powerStart) {
      markInserted();
      if (powerAllowed) canvas.dataset.phase = 'powering';
    }
    if (!powerAllowed && clock === TIMELINE.powerStart) {
      playing = false;
      canvas.dataset.phase = 'waiting';
    }
    if (clock === DURATION) {
      canvas.dataset.phase = 'finished';
      playing = false;
      finished();
    }
    draw();
    schedule();
  }
  function pause() {
    playing = false;
    if (frameId) {
      cancelAnimationFrame(frameId);
      frameId = 0;
    }
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  buildGeometry();
  resize();
  last = performance.now();
  schedule();
  if (reduced) {
    markInserted();
    canvas.dataset.phase = 'waiting';
  }
  return {
    done,
    inserted,
    allowPowerOn() {
      if (powerAllowed) return;
      powerAllowed = true;
      if (clock >= TIMELINE.powerStart) canvas.dataset.phase = 'powering';
      if (reduced) {
        clock = DURATION;
        canvas.dataset.phase = 'finished';
        draw();
        finished();
      } else if (!playing) {
        playing = true;
        last = performance.now();
        schedule();
      }
    },
    dispose() {
      pause();
      observer.disconnect();
      label.onload = null;
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
