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
// Relative cartridge geometry from Ressources/ShadowrunCartridge.png, corrected
// by the user's measurement of a PAL cartridge (2026-12-01): 127 mm wide, 88 mm
// high, 20 mm thick in the middle and about 17 mm at the screws. Only the front
// tapers, linearly from the centre line; see cartridgeFront. The photo outline
// is 92 high; see cartridgeY.
const PAL_CARTRIDGE = {
  height: 88,
  photoHeight: 92,
  // Photo height where the label recess begins; the label keeps its size.
  labelBottom: 46.75,
  thickness: { middle: 20, screws: 17, bevel: 1.05, edgeInset: 0.85, backPocket: 0.27 },
  // Molded vertical seams beside the grip and the rear label pocket (photo heights).
  seam: { x: 44, top: 46.7, bottom: 0.85, offset: 0.65, width: 0.85, shadowWidth: 0.55 },
  backPocket: { y: 64, width: 95, height: 38, radius: 4, edge: 0.8 },
  // Top lip: vertical seam stubs and the short horizontal lines beside the label.
  lip: {
    seamTop: 91.1,
    seamBottom: 87.5,
    seamWidth: 0.85,
    y: 87.8,
    inner: 45,
    outer: 61,
    lift: 0.3,
    width: 0.65,
  },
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
  // Grooved grip recess, measured by the user (2026-12-01): 72 by 6 mm, its top
  // 11 mm below the label's lower edge, 3 mm deep in the outer thirds and 5 mm
  // in the middle third. Its five ribs are left out at the user's request
  // (2026-12-01): at this scale they made the recess look restless.
  grip: {
    labelGap: 11,
    width: 72,
    height: 6,
    radius: 3,
    sideDepth: 3,
    centreDepth: 5,
    thirds: 3,
    rimWidth: 0.85,
    floorWidth: 0.6,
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
// Map a photo height on the cartridge face to the measured shell. The label
// zone already matches the measured sticker, so it only moves down; the lower
// face below it absorbs the difference.
export function cartridgeY(y) {
  const { photoHeight, height, labelBottom } = PAL_CARTRIDGE,
    shortfall = photoHeight - height;
  return y >= labelBottom ? y - shortfall : (y * (labelBottom - shortfall)) / labelBottom;
}
// Front face depth from the seam plane at x. The back is flat at half the
// middle thickness; the front tapers linearly from the centre line to the
// screw lines and stays at the screw thickness beyond them.
export function cartridgeFront(x) {
  const { middle, screws } = PAL_CARTRIDGE.thickness,
    t = Math.min(1, Math.abs(x) / PAL_CARTRIDGE.screw.x);
  return middle / 2 - (middle - screws) * t;
}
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
// The label artwork splits into halves at the front ridge.
const LABEL_SPLIT_U = 0.5;
// rr() emits four quarter arcs of equal length.
const RR_CORNERS = 4;
// Longest wait for the separate label image before the motion starts.
const LABEL_WAIT_MS = 1500;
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
const MOTION_GROUPS = Object.keys(MOTION).length;
// Clip-space components (x, y, z, w) of a projected CPU vertex.
const CLIP_COMPONENTS = 4;
const EDGE_DEPTH_BIAS = 0.0013;
// Ribbon half width in CSS pixels per unit of edge width.
const EDGE_RADIUS = 2.25;
// The software fallback never draws a ribbon thinner than this radius.
const SOFTWARE_MINIMUM_RADIUS = 1.25;
// Colours that change each frame (power LED and label flash) are read from a
// uniform slot; slot 0 means the vertex keeps its static colour.
const DYNAMIC_COLOR_SLOTS = 6;
// Floats per vertex attribute; a triangle's colour follows its three corners.
const ATTRIBUTE_SIZE = { vector: 3, color: 4, scalar: 1, uv: 2 };
const TRIANGLE_CORNERS = 3;
const glslFloat = (n) => (Number.isInteger(n) ? `${n}.0` : String(n));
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
  // Shaders compile and link without status queries: any query, including
  // attribute or uniform lookups, would wait for the GPU process. On a cold
  // browser that wait measured up to about 1.8 s on the hosted page, blocking
  // the main thread. KHR_parallel_shader_compile lets watchShaders poll instead.
  const parallelCompile = gl?.getExtension('KHR_parallel_shader_compile');
  function shader(type, src) {
    let s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  }
  function program(v, f) {
    const p = gl.createProgram(),
      shaders = [shader(gl.VERTEX_SHADER, v), shader(gl.FRAGMENT_SHADER, f)];
    for (const s of shaders) gl.attachShader(p, s);
    gl.linkProgram(p);
    p.shaders = shaders;
    return p;
  }
  // After completion: report a failed link with its compile logs, then free the shaders.
  function checkProgram(p) {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS))
      throw Error(
        [gl.getProgramInfoLog(p), ...p.shaders.map((s) => gl.getShaderInfoLog(s))].join('\n'),
      );
    for (const s of p.shaders) gl.deleteShader(s);
  }
  // WebGL keeps the whole model in static buffers in model coordinates. The
  // vertex shader repeats placeVertex and updateView: rigid part offsets, case
  // height, camera turn, perspective and framing. Per frame only uniforms change.
  const PLACE = `uniform vec3 motion[${MOTION_GROUPS}];uniform vec4 turn;uniform vec4 frame;uniform vec2 fit;
uniform vec4 dynamic[${DYNAMIC_COLOR_SLOTS}];
vec4 place(vec3 p,float group){vec3 m=motion[int(group+.5)];float y=p.y*m.x+m.y,z=p.z+m.z;
float X=p.x*turn.x-z*turn.y,Z=p.x*turn.y+z*turn.x,vy=-y*turn.z+Z*turn.w,vz=y*turn.w+Z*turn.z;
float w=1.-vz/${glslFloat(LOADING_CAMERA.distance)};
return vec4((X/w*frame.x-frame.y)*fit.x,-((vy/w-frame.w)*frame.x-frame.z)*fit.y,-vz/${glslFloat(LOADING_CAMERA.depthRange)}/w,w);}
vec4 tint(vec4 c,float slot){return slot>.5?dynamic[int(slot+.5)]:c;}`;
  const colorP = gl
    ? program(
        `attribute vec3 a;attribute float g;attribute vec4 c;attribute float k;varying vec4 col;${PLACE}
void main(){vec4 p=place(a,g);gl_Position=vec4(p.xyz*p.w,p.w);col=tint(c,k);}`,
        'precision mediump float;varying vec4 col;void main(){gl_FragColor=col;}',
      )
    : null;
  // Each edge vertex carries both endpoints, so the shader can widen the line
  // into a screen-space ribbon after projection.
  const lineP = gl
    ? program(
        `attribute vec3 a;attribute vec3 b;attribute float g;attribute vec4 c;attribute float k;
attribute float d;attribute float e;attribute float r;uniform vec2 view;varying vec4 col;varying float dist;${PLACE}
void main(){vec4 p=place(a,g),q=place(b,g);vec2 delta=(q.xy-p.xy)*view*.5;float len=length(delta);
col=tint(c,k);dist=d;if(len<.0001){gl_Position=vec4(2.,2.,2.,1.);return;}
vec2 o=vec2(-delta.y,delta.x)/len*r*2./view;vec4 v=e>.5?q:p;
gl_Position=vec4((v.xy+d*o)*v.w,(v.z-${glslFloat(EDGE_DEPTH_BIAS)})*v.w,v.w);}`,
        'precision mediump float;varying vec4 col;varying float dist;void main(){float x=abs(dist);float core=1.-smoothstep(.16,.52,x);float halo=.16*(1.-smoothstep(.26,1.,x));gl_FragColor=vec4(col.rgb,col.a*(core+halo));}',
      )
    : null;
  const texP = gl
    ? program(
        `attribute vec3 a;attribute float g;attribute vec2 uv;varying vec2 t;${PLACE}
void main(){vec4 p=place(a,g);gl_Position=vec4(p.xyz*p.w,p.w);t=uv;}`,
        'precision mediump float;uniform sampler2D tex;uniform float flash;uniform vec3 flashTint;uniform float flashGain;varying vec2 t;void main(){vec4 v=texture2D(tex,t);if(v.a<.02)discard;v.rgb=mix(v.rgb,flashTint,flash*min(1.,v.g*flashGain));gl_FragColor=v;}',
      )
    : null;
  let flashUniform = null,
    shadersReady = !gl;
  // Per-frame shader inputs, filled by updateView.
  const placement = {
    motion: new Float32Array(MOTION_GROUPS * RGB_COMPONENTS),
    turn: new Float32Array(CLIP_COMPONENTS),
    frame: new Float32Array(CLIP_COMPONENTS),
    fit: new Float32Array(2),
    view: new Float32Array(2),
    dynamic: new Float32Array(DYNAMIC_COLOR_SLOTS * CLIP_COMPONENTS),
  };
  const FLOAT_BYTES = Float32Array.BYTES_PER_ELEMENT;
  // The dynamic colour arrays of the current build, in uniform slot order.
  let dynamicPalette = [];
  // A static mesh: one buffer with interleaved attributes [name, size]. Its
  // attribute and placement-uniform locations are read once the program is linked.
  function mesh(program, attributes) {
    if (!gl) return null;
    let offset = 0;
    const names = attributes.map(([name, size]) => {
      const entry = [name, size, offset];
      offset += size;
      return entry;
    });
    return { program, stride: offset, buffer: gl.createBuffer(), count: 0, names };
  }
  function locate(target) {
    target.layout = target.names.map(([name, size, offset]) => [
      gl.getAttribLocation(target.program, name),
      size,
      offset,
    ]);
    target.uniforms = Object.keys(placement)
      .map((name) => [name, gl.getUniformLocation(target.program, name)])
      .filter(([, location]) => location);
  }
  const faceMesh = mesh(colorP, [
    ['a', ATTRIBUTE_SIZE.vector],
    ['g', ATTRIBUTE_SIZE.scalar],
    ['c', ATTRIBUTE_SIZE.color],
    ['k', ATTRIBUTE_SIZE.scalar],
  ]);
  const edgeMesh = mesh(lineP, [
    ['a', ATTRIBUTE_SIZE.vector],
    ['b', ATTRIBUTE_SIZE.vector],
    ['g', ATTRIBUTE_SIZE.scalar],
    ['c', ATTRIBUTE_SIZE.color],
    ['k', ATTRIBUTE_SIZE.scalar],
    ['d', ATTRIBUTE_SIZE.scalar],
    ['e', ATTRIBUTE_SIZE.scalar],
    ['r', ATTRIBUTE_SIZE.scalar],
  ]);
  const decalMesh = mesh(texP, [
    ['a', ATTRIBUTE_SIZE.vector],
    ['g', ATTRIBUTE_SIZE.scalar],
    ['uv', ATTRIBUTE_SIZE.uv],
  ]);
  // Poll shader completion without blocking, then finish the GL setup. A link
  // failure ends the loader like any other graphics failure: the game must stay
  // available, so the animation reports itself finished.
  function watchShaders() {
    if (!gl || disposed) return;
    const programs = [colorP, lineP, texP];
    if (
      parallelCompile &&
      !programs.every((p) => gl.getProgramParameter(p, parallelCompile.COMPLETION_STATUS_KHR))
    ) {
      requestAnimationFrame(watchShaders);
      return;
    }
    try {
      for (const p of programs) checkProgram(p);
    } catch (error) {
      console.warn('Loading animation shaders failed:', error);
      canvas.dataset.phase = 'finished';
      playing = false;
      markInserted();
      finished();
      return;
    }
    for (const target of [faceMesh, edgeMesh, decalMesh]) locate(target);
    flashUniform = gl.getUniformLocation(texP, 'flash');
    gl.useProgram(texP);
    gl.uniform3fv(gl.getUniformLocation(texP, 'flashTint'), LABEL_FLASH.tint);
    gl.uniform1f(gl.getUniformLocation(texP, 'flashGain'), LABEL_FLASH.gain);
    shadersReady = true;
    canvas.dataset.shaders = 'ready';
    tryBegin();
    draw();
  }
  function upload(target, values) {
    const data = new Float32Array(values);
    gl.bindBuffer(gl.ARRAY_BUFFER, target.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    target.count = data.length / target.stride;
  }
  function bindMesh(target) {
    gl.useProgram(target.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, target.buffer);
    for (const [location, size, offset] of target.layout) {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(
        location,
        size,
        gl.FLOAT,
        false,
        target.stride * FLOAT_BYTES,
        offset * FLOAT_BYTES,
      );
    }
    for (const [name, location] of target.uniforms) {
      const value = placement[name];
      if (name === 'motion') gl.uniform3fv(location, value);
      else if (name === 'fit' || name === 'view') gl.uniform2fv(location, value);
      else gl.uniform4fv(location, value);
    }
  }
  function unbindMesh(target) {
    for (const [location] of target.layout) gl.disableVertexAttribArray(location);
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
  // The label artwork is a separate WebP file that index.html preloads in parallel.
  label.src = new URL('./loading-label.webp', import.meta.url).href;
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
          clip: new Float64Array(CLIP_COMPONENTS),
          screen: new Float64Array(CLIP_COMPONENTS),
        };
        cache.set(key, v);
        vertices.push(v);
      }
      return v;
    }
    for (const f of faces) for (let i = 0; i < 3; i++) f[i] = vertex(f[i], f.group || 0);
    for (const e of edges) for (let i = 0; i < 2; i++) e[i] = vertex(e[i], e.group || 0);
    for (const d of decals) d.p = d.p.map((p) => vertex(p, d.group || 0));
    if (gl) uploadGeometry();
  }
  // Fill the static WebGL meshes once per geometry build.
  function uploadGeometry() {
    const dynamicColors = [ledColor, ledGlowColor, ledHaloColor, labelGlowColor, labelHaloColor];
    const slot = (col) => dynamicColors.indexOf(col) + 1;
    const faceData = [];
    for (const f of faces) {
      const col = f[TRIANGLE_CORNERS];
      for (let i = 0; i < TRIANGLE_CORNERS; i++)
        faceData.push(f[i].x, f[i].y, f[i].z, f[i].group, ...col, slot(col));
    }
    upload(faceMesh, faceData);
    const edgeData = [];
    for (const [p, q, col, width] of edges) {
      for (const i of RIBBON) {
        edgeData.push(p.x, p.y, p.z, q.x, q.y, q.z, p.group, ...col, slot(col));
        edgeData.push(i % 2 ? -1 : 1, i < 2 ? 0 : 1, EDGE_RADIUS * width);
      }
    }
    upload(edgeMesh, edgeData);
    const decalData = [];
    for (const d of decals) {
      d.first = decalData.length / decalMesh.stride;
      for (const i of QUAD)
        decalData.push(d.p[i].x, d.p[i].y, d.p[i].z, d.p[i].group, ...(d.uv ?? UV)[i]);
    }
    upload(decalMesh, decalData);
    dynamicPalette = dynamicColors;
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
    outlineRight.push([x, cartridgeY(y)]);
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
    const { middle, bevel, edgeInset, backPocket } = PAL_CARTRIDGE.thickness,
      back = z - middle / 2,
      ridge = PAL_CARTRIDGE.screw.x;
    // Front depth at x: the face tapers linearly from the centre line to the screws.
    const FZ = (x) => z + cartridgeFront(x);
    // Grip recess in measured heights, placed from the label's lower edge.
    const grip = PAL_CARTRIDGE.grip,
      labelShape = PAL_CARTRIDGE.label,
      gripTop = cartridgeY(labelShape.y - labelShape.imageHeight / 2) - grip.labelGap,
      gripLow = gripTop - grip.height,
      gripY = gripTop - grip.height / 2,
      gripHalf = grip.width / 2,
      third = gripHalf / grip.thirds;
    // Ridge and screw-line points on the top and bottom edges, shared by every
    // ring so the bridges keep matching vertex counts; without them the front
    // edge lines would run straight behind the raised centre.
    const edgeKinks = (x) => [-ridge, 0, ridge].filter((k) => Math.abs(k) < x - edgeInset);
    const topKinks = edgeKinks(outlineRight.at(-1)[0]).reverse(),
      bottomKinks = edgeKinks(outlineRight[0][0]);
    // side -1 is the flat back, 0 the seam plane and 1 the tapered front;
    // depthInset pulls the ring in from its face, inset shrinks the outline.
    // The ring carries its plain outline as core for the strip caps.
    const cartRing = (side, depthInset, inset) => {
      const depth = (x) => (side < 0 ? back + depthInset : side > 0 ? FZ(x) - depthInset : z);
      const p = outlineRight.map(([x, y]) => {
        const height = mix(inset, PAL_CARTRIDGE.height - inset, y / PAL_CARTRIDGE.height);
        return V(x - inset, bottom + height, depth(x - inset));
      });
      const left = p
        .slice()
        .reverse()
        .map((v) => V(-v[0], v[1], v[2]));
      const kinks = (xs, y) => xs.map((x) => V(x, y, depth(x)));
      const ring = [...p, ...kinks(topKinks, p.at(-1)[1]), ...left, ...kinks(bottomKinks, p[0][1])];
      ring.core = p.concat(left);
      return ring;
    };
    let b = cartRing(-1, 0, edgeInset),
      bb = cartRing(-1, bevel, 0),
      mid = cartRing(0, 0, 0),
      ff = cartRing(1, bevel, 0),
      f = cartRing(1, 0, edgeInset);
    bridge(b, bb, C.side);
    bridge(bb, mid, C.side);
    bridge(mid, ff, C.side);
    bridge(ff, f, C.front);
    // Exact front/back caps made of horizontal strips, preserving scalloped
    // concavities. Front strips also break at the centre ridge and the screw lines.
    // One horizontal cap strip between two rows; xs are interior columns.
    const strip = (lower, upper, xs) => {
      const row = (edge) => [edge[0], ...xs.map((x) => V(x, edge[0][1], FZ(x))), edge[1]];
      const a = row(lower),
        b = row(upper);
      for (let j = 0; j < a.length - 1; j++) poly([a[j], a[j + 1], b[j + 1], b[j]], C.front);
    };
    // The front strip around the grip recess leaves the recess's bounding box
    // open; its rounded ends are filled separately with the recess.
    const cap = (p, ridged) => {
      const n = outlineRight.length;
      for (let i = 0; i < n - 1; i++) {
        const right = [p[i], p[i + 1]],
          left = [p[2 * n - 1 - i], p[2 * n - 2 - i]],
          reach = Math.min(right[0][0], right[1][0]),
          inner = ridged ? [-ridge, 0, ridge].filter((x) => Math.abs(x) < reach) : [];
        if (!ridged || right[0][1] > gripLow || right[1][1] < gripTop) {
          strip([left[0], right[0]], [left[1], right[1]], inner);
          continue;
        }
        const at = (edge, y) => {
          const t = (y - edge[0][1]) / (edge[1][1] - edge[0][1]);
          return V(mix(edge[0][0], edge[1][0], t), y, mix(edge[0][2], edge[1][2], t));
        };
        const r0 = at(right, gripLow),
          r1 = at(right, gripTop),
          l0 = at(left, gripLow),
          l1 = at(left, gripTop),
          outside = inner.filter((x) => Math.abs(x) > gripHalf);
        strip([left[0], right[0]], [l0, r0], inner);
        strip([l1, r1], [left[1], right[1]], inner);
        strip(
          [l0, V(-gripHalf, gripLow, FZ(gripHalf))],
          [l1, V(-gripHalf, gripTop, FZ(gripHalf))],
          outside.filter((x) => x < 0),
        );
        strip(
          [V(gripHalf, gripLow, FZ(gripHalf)), r0],
          [V(gripHalf, gripTop, FZ(gripHalf)), r1],
          outside.filter((x) => x > 0),
        );
      }
    };
    cap(b.core, false);
    cap(f.core, true);
    for (let [p, col, w] of [
      [b, C.dim, 0.65],
      [bb, C.dim, 0.75],
      [mid, C.faint, 0.55],
      [ff, C.edge, 0.85],
      [f, C.bright, 1.05],
    ])
      path(p, col, w, true);
    // Face details take photo heights and follow the tapered front.
    const P = (x, y, offset = 0.3) => V(x, bottom + cartridgeY(y), FZ(x) + offset);
    // Split 2D face points at the ridge and screw lines, so lines and panels
    // bend with the face instead of cutting through it.
    const KINKS = [-ridge, 0, ridge];
    function bend(points, closed, kinks = KINKS) {
      const out = [];
      const count = closed ? points.length : points.length - 1;
      for (let i = 0; i < count; i++) {
        const [x0, y0] = points[i],
          [x1, y1] = points[(i + 1) % points.length];
        out.push([x0, y0]);
        for (const k of x0 < x1 ? kinks : kinks.slice().reverse())
          if ((k - x0) * (k - x1) < 0) out.push([k, mix(y0, y1, (k - x0) / (x1 - x0))]);
      }
      if (!closed) out.push(points.at(-1));
      return out;
    }
    const facePath = (points, offset, col, width, closed = false) =>
      path(
        bend(points, closed).map(([x, y]) => P(x, y, offset)),
        col,
        width,
        closed,
      );
    // A rounded panel on the face: filled as one convex half on each side of the
    // centre ridge (panels stay inside the screw lines), outlined along the bend.
    const FR = (cx, cy, w, h, r, offset, fill, edge = C.dim, lw = 0.8) => {
      const outline = rr(cx, cy, w, h, r);
      const bent = bend(outline, true);
      for (const keep of [(x) => x <= 0, (x) => x >= 0])
        poly(
          bent.filter(([x]) => keep(x)).map(([x, y]) => P(x, y, offset)),
          fill,
        );
      facePath(outline, offset, edge, lw, true);
    };
    // The label proportions follow the photographed sticker and its molded recess.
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
      // Two halves meet at the ridge; each keeps its half of the artwork.
      const half = labelShape.imageWidth / 2,
        top = labelShape.y + labelShape.imageHeight / 2,
        low = labelShape.y - labelShape.imageHeight / 2;
      for (const [x0, x1, u0, u1] of [
        [-half, 0, 0, LABEL_SPLIT_U],
        [0, half, LABEL_SPLIT_U, 1],
      ])
        decals.push({
          tex: labelTex,
          p: [
            P(x0, top, labelShape.imageLift),
            P(x1, top, labelShape.imageLift),
            P(x1, low, labelShape.imageLift),
            P(x0, low, labelShape.imageLift),
          ],
          uv: [
            [u0, 0],
            [u1, 0],
            [u1, 1],
            [u0, 1],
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
    );
    facePath(labelOutline, LABEL_FLASH.lift, labelHaloColor, LABEL_FLASH.haloWidth, true);
    facePath(labelOutline, LABEL_FLASH.lift, labelGlowColor, LABEL_FLASH.glowWidth, true);
    // Molded vertical separation lines and top panel lip from the PAL cartridge photograph.
    const { seam, lip } = PAL_CARTRIDGE;
    for (let x of [-seam.x, seam.x]) {
      path([P(x, lip.seamTop), P(x, lip.seamBottom)], C.edge, lip.seamWidth);
      path([P(x, seam.top), P(x, seam.bottom)], C.edge, seam.width);
      const shadow = x + Math.sign(x) * seam.offset;
      path([P(shadow, seam.top), P(shadow, seam.bottom)], C.faint, seam.shadowWidth);
    }
    for (const side of [-1, 1])
      facePath(
        [
          [side * lip.outer, lip.y],
          [side * lip.inner, lip.y],
        ],
        lip.lift,
        C.dim,
        lip.width,
      );
    // Grip recess: walls from the rim down to a floor that follows the face
    // taper, deeper in the middle third.
    const M = (x, y, depth = 0) => V(x, bottom + y, FZ(x) - depth);
    const depthAt = (x) => (Math.abs(x) < third ? grip.centreDepth : grip.sideDepth);
    const rimRaw = rr(0, gripY, grip.width, grip.height, grip.radius),
      rim = bend(rimRaw, true, [-third, 0, third]);
    // Face-level fill between the box-shaped cap opening and the rounded ends.
    const quarter = rimRaw.length / RR_CORNERS;
    rimRaw.forEach((_, i) => {
      if (i % quarter === quarter - 1) return;
      const corner = Math.floor(i / quarter),
        cornerX = corner < 2 ? gripHalf : -gripHalf,
        cornerY = corner === 1 || corner === 2 ? gripTop : gripLow;
      poly([M(cornerX, cornerY), M(...rimRaw[i]), M(...rimRaw[i + 1])], C.front);
    });
    rim.forEach(([x0, y0], i) => {
      const [x1, y1] = rim[(i + 1) % rim.length],
        depth = depthAt((x0 + x1) / 2);
      poly([M(x0, y0), M(x1, y1), M(x1, y1, depth), M(x0, y0, depth)], C.side);
    });
    // Each third is outlined once; the middle floor is filled in two planar
    // halves that meet at the face ridge without a drawn seam.
    const floor = (from, to, depth) =>
      rim.filter(([x]) => x >= from && x <= to).map(([x, y]) => M(x, y, depth));
    for (const [from, to, depth] of [
      [-gripHalf, -third, grip.sideDepth],
      [-third, third, grip.centreDepth],
      [third, gripHalf, grip.sideDepth],
    ]) {
      const fills = from < 0 && to > 0 ? [floor(from, 0, depth), floor(0, to, depth)] : [];
      for (const part of fills.length ? fills : [floor(from, to, depth)]) poly(part, C.inset);
      path(floor(from, to, depth), C.dim, grip.floorWidth, true);
    }
    for (const x of [-third, third])
      poly(
        [
          M(x, gripLow, grip.sideDepth),
          M(x, gripTop, grip.sideDepth),
          M(x, gripTop, grip.centreDepth),
          M(x, gripLow, grip.centreDepth),
        ],
        C.side,
      );
    path(
      rim.map(([x, y]) => M(x, y)),
      C.edge,
      grip.rimWidth,
      true,
    );
    // Smaller gamebit heads sit inside the two unchanged circular recesses, at
    // the depth of their inner (thicker) edge on the taper.
    const screw = PAL_CARTRIDGE.screw;
    const screwY = cartridgeY(screw.y),
      screwZ = FZ(screw.x - screw.recess / 2);
    for (const x of [-screw.x, screw.x]) {
      oval(
        x,
        bottom + screwY,
        screwZ + screw.recessLift,
        screw.recess,
        screw.recess,
        C.inset,
        C.edge,
      );
      oval(x, bottom + screwY, screwZ + screw.headLift, screw.head, screw.head, C.button, C.dim);
      const shape = [];
      for (let i = 0; i < screw.bitPoints; i++) {
        const angle = (i * Math.PI) / (screw.bitPoints / 2),
          radius = i % 2 ? screw.bitInner : screw.bitOuter;
        shape.push(
          V(
            x + radius * Math.cos(angle),
            bottom + screwY + radius * Math.sin(angle),
            screwZ + screw.bitLift,
          ),
        );
      }
      poly(shape, C.inset);
      path(shape, C.dim, screw.edge, true);
    }
    // Molded back label pocket and rear seam (also real geometry) on the flat back.
    const pocket = PAL_CARTRIDGE.backPocket;
    front(
      0,
      bottom + cartridgeY(pocket.y),
      pocket.width,
      pocket.height,
      pocket.radius,
      back - backPocket,
      C.side,
      C.dim,
      pocket.edge,
    );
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
    const sx = (scale * 2) / W,
      sy = (scale * 2) / H;
    if (gl) {
      setPlacement(pose, power, sx, sy);
      return;
    }
    for (const v of vertices) placeVertex(v, pose.bottom, power, pose.eject);
    const hw = canvas.width / 2,
      hh = canvas.height / 2;
    for (const v of vertices) {
      const p = v.clip;
      p[0] = (p[0] * pose.zoom - cx) * sx;
      p[1] = -((p[1] - anchorY) * pose.zoom - cy) * sy;
      v.screen[0] = (p[0] + 1) * hw;
      v.screen[1] = (1 - p[1]) * hh;
      v.screen[2] = p[2];
      v.screen[CLIP_W] = p[CLIP_W];
    }
  }
  // Shader counterpart of placeVertex: per motion group a case-height scale,
  // height offset and depth offset; then turn, framing and dynamic colours.
  function setPlacement(pose, power, sx, sy) {
    const scale = CONSOLE_HEIGHT.height / (CONSOLE_HEIGHT.originalTop - CONSOLE_HEIGHT.base),
      groups = [
        [MOTION.STATIC, scale, -CONSOLE_HEIGHT.base * scale, 0],
        [MOTION.POWER, scale, -CONSOLE_HEIGHT.base * scale, -POWER_SLIDER.travel * power],
        [MOTION.CARTRIDGE, 1, pose.bottom, 0],
        [MOTION.EJECT, scale, (pose.eject - CONSOLE_HEIGHT.base) * scale, 0],
      ];
    for (const [group, ...values] of groups) placement.motion.set(values, group * RGB_COMPONENTS);
    placement.turn.set([c, s, ce, se]);
    placement.frame.set([pose.zoom, framing.cx, framing.cy, anchorY]);
    placement.fit.set([sx, sy]);
    placement.view.set([W, H]);
    dynamicPalette.forEach((col, i) => placement.dynamic.set(col, (i + 1) * CLIP_COMPONENTS));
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
    if (!W || !vertices.length || !shadersReady) return;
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
    bindMesh(faceMesh);
    gl.drawArrays(gl.TRIANGLES, 0, faceMesh.count);
    unbindMesh(faceMesh);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    // Decals and glowing ribbons share the geometry depth buffer.
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.activeTexture(gl.TEXTURE0);
    bindMesh(decalMesh);
    for (const d of decals) {
      gl.uniform1f(flashUniform, d.tex === labelTex ? labelFlash : 0);
      gl.bindTexture(gl.TEXTURE_2D, d.tex);
      gl.drawArrays(gl.TRIANGLES, d.first, QUAD.length);
    }
    unbindMesh(decalMesh);
    gl.depthMask(false);
    bindMesh(edgeMesh);
    gl.drawArrays(gl.TRIANGLES, 0, edgeMesh.count);
    unbindMesh(edgeMesh);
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
          ids.map((i) => (d.uv ?? uv)[i]),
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
      let r = Math.max(SOFTWARE_MINIMUM_RADIUS, EDGE_RADIUS * width * lineScale),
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
  let begun = false,
    disposed = false;
  function tryBegin() {
    if (begun || !labelSettled || !shadersReady) return;
    begun = true;
    last = performance.now();
    schedule();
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
  // Motion starts once the shaders are ready and the label artwork has arrived,
  // so the label never appears mid-turn; a slow or missing label holds the
  // loader for LABEL_WAIT_MS at most.
  let labelSettled = false;
  function settleLabel() {
    labelSettled = true;
    tryBegin();
  }
  if (label.complete) settleLabel();
  label.addEventListener('load', settleLabel);
  label.addEventListener('error', settleLabel);
  setTimeout(settleLabel, LABEL_WAIT_MS);
  watchShaders();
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
      disposed = true;
      pause();
      observer.disconnect();
      label.onload = null;
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
