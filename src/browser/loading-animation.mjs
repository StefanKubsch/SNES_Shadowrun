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
const TIMELINE = {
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
  y: 67,
  width: 108.4,
  height: 38,
  radius: 4,
  lift: 0.55,
  glowWidth: 3.2,
  glowOpacity: 0.7,
  haloWidth: 8,
  haloOpacity: 0.2,
};
const MILLISECONDS_PER_SECOND = 1000;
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
  const C = {
    edge: [0.32, 0.74, 0.44, 1],
    bright: [0.57, 0.97, 0.65, 1],
    dim: [0.19, 0.45, 0.28, 1],
    faint: [0.1, 0.25, 0.16, 1],
    top: [0.024, 0.062, 0.037, 1],
    side: [0.016, 0.04, 0.025, 1],
    front: [0.022, 0.049, 0.031, 1],
    inset: [0.006, 0.018, 0.01, 1],
    button: [0.032, 0.082, 0.049, 1],
    black: [0.006, 0.015, 0.009, 1],
    pin: [0.035, 0.11, 0.057, 1],
  };
  const DURATION = TIMELINE.duration,
    reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let clock = reduced ? TIMELINE.powerStart : 0,
    playing = !reduced,
    last = performance.now(),
    W,
    H,
    scale,
    yaw,
    elev,
    cx,
    cy,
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
        'attribute vec3 a;attribute vec4 c;varying vec4 col;void main(){gl_Position=vec4(a,1.);col=c;}',
        'precision mediump float;varying vec4 col;void main(){gl_FragColor=col;}',
      )
    : null;
  const lineP = gl
    ? program(
        'attribute vec3 a;attribute vec4 c;attribute float d;varying vec4 col;varying float dist;void main(){gl_Position=vec4(a,1.);col=c;dist=d;}',
        'precision mediump float;varying vec4 col;varying float dist;void main(){float x=abs(dist);float core=1.-smoothstep(.16,.52,x);float halo=.16*(1.-smoothstep(.26,1.,x));gl_FragColor=vec4(col.rgb,col.a*(core+halo));}',
      )
    : null;
  const texP = gl
    ? program(
        'attribute vec3 a;attribute vec2 uv;varying vec2 t;void main(){gl_Position=vec4(a,1.);t=uv;}',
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
  const faceBatch = batch(colorP, 7, [
    ['a', 3, 0],
    ['c', 4, 3],
  ]);
  const edgeBatch = batch(lineP, 8, [
    ['a', 3, 0],
    ['c', 4, 3],
    ['d', 1, 7],
  ]);
  const decalBatch = batch(texP, 5, [
    ['a', 3, 0],
    ['uv', 2, 3],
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
  function textTex(str, weight = 'normal', color = '#4eaa6c') {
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
  const motion = { STATIC: 0, POWER: 1, CARTRIDGE: 2 };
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
    tagSince(start, motion.CARTRIDGE);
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
          clip: new Float64Array(3),
          screen: new Float64Array(3),
        };
        cache.set(key, v);
        vertices.push(v);
      }
      return v;
    }
    for (const f of faces) for (let i = 0; i < 3; i++) f[i] = vertex(f[i], f.group || 0);
    for (const e of edges) for (let i = 0; i < 2; i++) e[i] = vertex(e[i], e.group || 0);
    for (const d of decals) d.p = d.p.map((p) => vertex(p, d.group || 0));
    // Framing is based on the same triangle vertices as V4, not on line-only details.
    for (const f of faces) for (let i = 0; i < 3; i++) f[i].bounds = true;
    if (gl) {
      reserve(faceBatch, faces.length * 21);
      reserve(edgeBatch, edges.length * 48);
      reserve(decalBatch, 30);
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
  function topText(str, x, z, y, size = 4, weight = 'normal', color = '#4eaa6c') {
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
    tagSince(start, motion.POWER);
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
    raised(
      0,
      PAL_CONTROLS.z,
      PAL_CONTROLS.ejectFaceWidth,
      PAL_CONTROLS.ejectFaceDepth,
      PAL_CONTROLS.ejectFaceRadius,
      PAL_CONTROLS.ejectY,
      PAL_CONTROLS.ejectHeight,
    );
    raised(
      PAL_CONTROLS.x,
      PAL_CONTROLS.z,
      PAL_CONTROLS.resetWidth,
      PAL_CONTROLS.resetDepth,
      PAL_CONTROLS.resetRadius,
      PAL_CONTROLS.resetY,
      PAL_CONTROLS.resetHeight,
    );
    topText('EJECT', 0, PAL_PRINT.eject.z, PAL_PRINT.eject.y, PAL_PRINT.eject.height, 'bold');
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
      let q = textTex(String(s < 0 ? 1 : 2), 'normal', '#488b5e');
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
  // Cartridge front silhouette: rounded corner transitions, five scallops each side.
  const outlineRight = [];
  function R(x, y) {
    outlineRight.push([x, y]);
  }
  R(59.5, 0);
  R(61.8, 0.5);
  R(63, 1.8);
  R(63.5, 3.8);
  R(63.5, 64.3);
  for (let i = 0; i < 5; i++) {
    let b = 64.5 + i * 4.3;
    R(63.5, b);
    R(62.2, b + 0.35);
    R(61.2, b + 1.05);
    R(60.8, b + 1.75);
    R(61.2, b + 2.5);
    R(62.2, b + 3.15);
    R(63.5, b + 3.55);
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
        V(x - inset, bottom + mix(inset, 92 - inset, y / 92), zz),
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
    // Recessed label frame, stepped bevel, simplified monochrome contour interpretation of the original cover.
    FR(0, 67, 111, 40, 5, 0.2, C.button, C.edge, 0.9);
    FR(0, 67, 108.4, 38, 4, 0.34, C.black, C.dim, 0.7);
    if (labelTex)
      decals.push({
        tex: labelTex,
        p: [P(-53.3, 85.8, 0.46), P(53.3, 85.8, 0.46), P(53.3, 48.2, 0.46), P(-53.3, 48.2, 0.46)],
      });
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
    // Three-section horizontal finger grip, with two nested lips and rounded rib ends.
    FR(0, 32, 76.5, 10.8, 5.3, 0.21, C.button, C.edge, 0.9);
    FR(0, 32, 73.7, 8.3, 4.1, 0.36, C.inset, C.dim, 0.75);
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 5; i++) {
        let x = -35.1 + j * 24.1,
          y = 29.6 + i * 1.18;
        line(P(x, y, 0.49), P(x + 22, y, 0.49), C.dim, 0.7);
      }
    for (let x of [-12, 12]) line(P(x, 28.3, 0.5), P(x, 35.7, 0.5), C.dim, 0.8);
    // Two recessed gamebit screws, never manually hidden by insertion.
    for (let x of [-57, 57]) {
      oval(x, bottom + 7, FZ + 0.21, 5.7, 5.7, C.inset, C.edge);
      oval(x, bottom + 7, FZ + 0.32, 4.2, 4.2, C.button, C.dim);
      let p = [];
      for (let i = 0; i < 12; i++) {
        let a = (i * Math.PI) / 6,
          r = i % 2 ? 1.05 : 1.55;
        p.push(P(x + r * Math.cos(a), 7 + r * Math.sin(a), 0.45));
      }
      poly(p, C.inset);
      path(p, C.dim, 0.6, true);
    }
    // Flat molded cartridge face: no decorative surface grid.
    // Molded back label pocket and rear seam (also real geometry).
    front(0, bottom + 64, 95, 38, 4, z - 10.02, C.side, C.dim, 0.8);
  }
  // Transform each unique vertex once per frame, shared by faces, decals and edges.
  function updateView() {
    const progress = reduced ? 1 : smooth(clock / TIMELINE.cameraEnd),
      power = smooth((clock - TIMELINE.powerStart) / TIMELINE.powerTravel);
    labelFlash = reduced
      ? 0
      : smooth((clock - TIMELINE.flashStart) / TIMELINE.flashRise) *
        (1 - smooth((clock - TIMELINE.flashStart - TIMELINE.flashRise) / TIMELINE.flashFall));
    canvas.dataset.labelFlash = labelFlash > 0 ? 'active' : 'off';
    yaw = mix(-0.58, 0.37, progress);
    elev = mix(0.47, 0.42, progress);
    const c = Math.cos(yaw),
      s = Math.sin(yaw),
      ce = Math.cos(elev),
      se = Math.sin(elev),
      bottom = mix(116, 39.5, smooth((clock - 0.55) / 3.2));
    for (let channel = 0; channel < RGB_COMPONENTS; channel++) {
      ledColor[channel] = mix(POWER_LED.off[channel], POWER_LED.on[channel], power);
    }
    ledGlowColor[COLOR_ALPHA] = POWER_LED.glowOpacity * power;
    ledHaloColor[COLOR_ALPHA] = POWER_LED.haloOpacity * power;
    labelGlowColor[COLOR_ALPHA] = LABEL_FLASH.glowOpacity * labelFlash;
    labelHaloColor[COLOR_ALPHA] = LABEL_FLASH.haloOpacity * labelFlash;
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;
    for (const v of vertices) {
      const y = v.y + (v.group === motion.CARTRIDGE ? bottom : 0),
        z = v.z - (v.group === motion.POWER ? POWER_SLIDER.travel * power : 0),
        X = v.x * c - z * s,
        Z = v.x * s + z * c,
        Y = -y * ce + Z * se;
      v.view[0] = X;
      v.view[1] = Y;
      v.view[2] = y * se + Z * ce;
      if (v.bounds) {
        minX = Math.min(minX, X);
        maxX = Math.max(maxX, X);
        minY = Math.min(minY, Y);
        maxY = Math.max(maxY, Y);
      }
    }
    cx = (minX + maxX) / 2;
    cy = (minY + maxY) / 2;
    scale = Math.min(W / (maxX - minX + 24), H / (maxY - minY + 24)) * mix(0.84, 0.99, progress);
    const sx = (scale * 2) / W,
      sy = (scale * 2) / H,
      hw = canvas.width / 2,
      hh = canvas.height / 2;
    for (const v of vertices) {
      const p = v.clip;
      p[0] = (v.view[0] - cx) * sx;
      p[1] = -(v.view[1] - cy) * sy;
      p[2] = -v.view[2] / 400;
      if (!gl) {
        v.screen[0] = (p[0] + 1) * hw;
        v.screen[1] = (1 - p[1]) * hh;
        v.screen[2] = p[2];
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
    updateView();
    if (!gl) {
      softwareDraw();
      return;
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.006, 0.015, 0.009, 1);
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
        a[n++] = v[2] - 0.0013;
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
  const backgroundPixel = pack(2, 4, 2);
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
      const u0 = tex ? uv[0][0] : 0,
        ud1 = tex ? uv[1][0] - u0 : 0,
        ud2 = tex ? uv[2][0] - u0 : 0,
        v0 = tex ? uv[0][1] : 0,
        vd1 = tex ? uv[1][1] - v0 : 0,
        vd2 = tex ? uv[2][1] - v0 : 0;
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
            let U = u0 + u * ud1 + v * ud2,
              Vv = v0 + u * vd1 + v * vd2;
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
