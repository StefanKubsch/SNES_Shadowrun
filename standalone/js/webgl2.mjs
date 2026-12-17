// The WebGL 2 subset of the CRT filter (src/crt) over the host's OpenGL functions
// (globalThis.__gl, src/webgl.rs), a canvas stand-in with its CSS box in window
// pixels, and ResizeObserver. WebGL's default framebuffer is the host's canvas
// framebuffer; the host copies it into the window.
const native = globalThis.__gl;

// WebGL enums are the OpenGL values.
const CONSTANTS = {
  TRIANGLE_STRIP: 0x0005,
  SCISSOR_TEST: 0x0c11,
  TEXTURE_2D: 0x0de1,
  UNSIGNED_BYTE: 0x1401,
  INT: 0x1404,
  FLOAT: 0x1406,
  RED: 0x1903,
  RGBA: 0x1908,
  NEAREST: 0x2600,
  LINEAR: 0x2601,
  TEXTURE_MAG_FILTER: 0x2800,
  TEXTURE_MIN_FILTER: 0x2801,
  TEXTURE_WRAP_S: 0x2802,
  TEXTURE_WRAP_T: 0x2803,
  RGBA8: 0x8058,
  CLAMP_TO_EDGE: 0x812f,
  R32F: 0x822e,
  TEXTURE0: 0x84c0,
  TEXTURE1: 0x84c1,
  TEXTURE2: 0x84c2,
  TEXTURE3: 0x84c3,
  RGBA32F: 0x8814,
  RGBA16F: 0x881a,
  FRAGMENT_SHADER: 0x8b30,
  VERTEX_SHADER: 0x8b31,
  SAMPLER_2D: 0x8b5e,
  COMPILE_STATUS: 0x8b81,
  LINK_STATUS: 0x8b82,
  ACTIVE_UNIFORMS: 0x8b86,
  FRAMEBUFFER_COMPLETE: 0x8cd5,
  COLOR_ATTACHMENT0: 0x8ce0,
  COLOR_ATTACHMENT1: 0x8ce1,
  FRAMEBUFFER: 0x8d40,
};
const BOOLEAN_PARAMETERS = new Set([CONSTANTS.COMPILE_STATUS, CONSTANTS.LINK_STATUS]);

// WebGL objects wrap the OpenGL names.
class Handle {
  constructor(id) {
    this.id = id;
  }
}
const id = (handle) => handle?.id ?? 0;
const floats = (values) => (values instanceof Float32Array ? values : Float32Array.from(values));

function createContext(canvas) {
  const parameter = (value, name) => (BOOLEAN_PARAMETERS.has(name) ? value !== 0 : value);
  return {
    ...CONSTANTS,
    canvas,
    // Desktop OpenGL 4.3 renders to float targets; parallel compilation is not offered.
    getExtension: (name) => (name === 'EXT_color_buffer_float' ? {} : null),
    createShader: (type) => new Handle(native.createShader(type)),
    shaderSource: (shader, text) => native.shaderSource(id(shader), text),
    compileShader: (shader) => native.compileShader(id(shader)),
    getShaderParameter: (shader, name) =>
      parameter(native.getShaderParameter(id(shader), name), name),
    getShaderInfoLog: (shader) => native.getShaderInfoLog(id(shader)),
    deleteShader: (shader) => native.deleteShader(id(shader)),
    createProgram: () => new Handle(native.createProgram()),
    attachShader: (program, shader) => native.attachShader(id(program), id(shader)),
    detachShader: (program, shader) => native.detachShader(id(program), id(shader)),
    linkProgram(program) {
      program.uniforms = null;
      native.linkProgram(id(program));
    },
    getProgramParameter: (program, name) =>
      parameter(native.getProgramParameter(id(program), name), name),
    getProgramInfoLog: (program) => native.getProgramInfoLog(id(program)),
    deleteProgram: (program) => native.deleteProgram(id(program)),
    useProgram: (program) => native.useProgram(id(program)),
    getActiveUniform(program, index) {
      const [name, size, type] = native.getActiveUniform(id(program), index);
      return { name, size, type };
    },
    // Locations are fixed once a program is linked; they are kept per program, because
    // asking the driver in every picture (the CRT filter does) made NVIDIA's driver
    // busy-wait for the GPU, which in 4K full screen cost refreshes and sound.
    getUniformLocation(program, name) {
      program.uniforms ??= new Map();
      if (!program.uniforms.has(name)) {
        const location = native.getUniformLocation(id(program), name);
        program.uniforms.set(name, location < 0 ? null : new Handle(location));
      }
      return program.uniforms.get(name);
    },
    uniform1i: (location, x) => location && native.uniform1i(location.id, x),
    uniform1f: (location, x) => location && native.uniform1f(location.id, x),
    uniform2f: (location, x, y) => location && native.uniform2f(location.id, x, y),
    uniform3f: (location, x, y, z) => location && native.uniform3f(location.id, x, y, z),
    uniform4f: (location, x, y, z, w) => location && native.uniform4f(location.id, x, y, z, w),
    uniformMatrix3fv: (location, transpose, values) =>
      location && native.uniformMatrix3fv(location.id, transpose, floats(values)),
    createTexture: () => new Handle(native.createTexture()),
    bindTexture: (target, texture) => native.bindTexture(target, id(texture)),
    activeTexture: (unit) => native.activeTexture(unit),
    texParameteri: (target, name, value) => native.texParameteri(target, name, value),
    texStorage2D: (target, levels, format, width, height) =>
      native.texStorage2D(target, levels, format, width, height),
    texSubImage2D: (target, level, x, y, width, height, format, type, data) =>
      native.texSubImage2D(target, level, x, y, width, height, format, type, data),
    deleteTexture: (texture) => native.deleteTexture(id(texture)),
    createFramebuffer: () => new Handle(native.createFramebuffer()),
    // null is the canvas.
    bindFramebuffer: (target, framebuffer) =>
      native.bindFramebuffer(target, framebuffer ? framebuffer.id : canvas.framebuffer),
    framebufferTexture2D: (target, attachment, textureTarget, texture, level) =>
      native.framebufferTexture2D(target, attachment, textureTarget, id(texture), level),
    checkFramebufferStatus: (target) => native.checkFramebufferStatus(target),
    drawBuffers: (buffers) => native.drawBuffers([...buffers]),
    deleteFramebuffer: (framebuffer) => native.deleteFramebuffer(id(framebuffer)),
    viewport: (x, y, width, height) => native.viewport(x, y, width, height),
    enable: (capability) => native.enable(capability),
    disable: (capability) => native.disable(capability),
    scissor: (x, y, width, height) => native.scissor(x, y, width, height),
    drawArrays: (mode, first, count) => native.drawArrays(mode, first, count),
    readPixels: (x, y, width, height, format, type, out) =>
      native.readPixels(x, y, width, height, format, type, out),
  };
}

// The canvas: drawing buffer size (width, height, which reallocate the host's
// framebuffer), CSS box in window pixels (left, top from the window's top left) and
// the style properties crt.mjs sets.
export function createCanvas() {
  let width = 300,
    height = 150,
    context = null;
  const canvas = {
    style: {},
    dataset: {},
    box: { left: 0, top: 0, width, height },
    framebuffer: native.canvasResize(width, height),
    get width() {
      return width;
    },
    set width(value) {
      width = Math.max(1, Math.round(value));
      this.framebuffer = native.canvasResize(width, height);
    },
    get height() {
      return height;
    },
    set height(value) {
      height = Math.max(1, Math.round(value));
      this.framebuffer = native.canvasResize(width, height);
    },
    getContext(type) {
      if (type !== 'webgl2') return null;
      context ??= createContext(canvas);
      return context;
    },
    getBoundingClientRect() {
      const { left, top, width: w, height: h } = this.box;
      return { left, top, width: w, height: h, right: left + w, bottom: top + h, x: left, y: top };
    },
    // No border: offset and client sizes agree.
    get offsetWidth() {
      return this.box.width;
    },
    get offsetHeight() {
      return this.box.height;
    },
    get clientWidth() {
      return this.box.width;
    },
    get clientHeight() {
      return this.box.height;
    },
    clientLeft: 0,
    clientTop: 0,
  };
  return canvas;
}

// ResizeObserver: the host reports the canvas box through resizeCanvas.
const observers = new Set();
globalThis.ResizeObserver = class ResizeObserver {
  constructor(callback) {
    this.callback = callback;
    this.targets = new Set();
  }
  observe(target) {
    this.targets.add(target);
    observers.add(this);
  }
  unobserve(target) {
    this.targets.delete(target);
  }
  disconnect() {
    this.targets.clear();
    observers.delete(this);
  }
};
globalThis.devicePixelRatio = 1;

// A new box for the canvas in window pixels; observers receive its device-pixel size.
// The box is in window pixels; the canvas renders at renderWidth x renderHeight, which
// the host scales to the box (by default the box's own size).
export function resizeCanvas(
  canvas,
  left,
  top,
  width,
  height,
  renderWidth = width,
  renderHeight = height,
) {
  canvas.box = { left, top, width, height };
  for (const observer of observers)
    if (observer.targets.has(canvas))
      observer.callback([
        {
          target: canvas,
          contentRect: { width, height },
          devicePixelContentBoxSize: [{ inlineSize: renderWidth, blockSize: renderHeight }],
        },
      ]);
}
