// CRT filter (docs/CRT-FILTER.md): draws source frames on a canvas, either
// through the tube's signal path and beam in the video raster, or as plain
// pixels. Generic: it knows source and monitor profiles, nothing about the game.
//
//   const crt = createCrt(canvas, { source, monitor, enabled, output });
//                                  // output: 'auto' (Display P3 where supported), 'srgb', 'display-p3'
//   crt.draw(pixels);              // RGBA, source.width * source.height * 4 bytes
//   crt.setEnabled(false);         // immediately redraws the last frame
//   crt.setControls({ brightness: 0.02, contrast: 1.2 }); // immediately redraws
//   crt.toSource(clientX, clientY) // screen point to fractional source pixel
//   crt.layout                     // aspect ratio and source picture position
//
// Output uses the full canvas device-pixel size; this module sets its CSS
// aspect ratio. The tube requires WebGL2 and EXT_color_buffer_float.
// Otherwise only the plain picture is available (available=false), drawn with
// 2D if WebGL2 is absent.
//
// Colour space: plain output passes source bytes through unchanged and is
// always shown as sRGB. Only the tube converts phosphor light into Display P3,
// and only where the browser can tag the drawing buffer accordingly.
import { crtContext } from './context.mjs';
import {
  monitorSurface,
  outputLayout,
  outputToSource,
  outputToSurface,
  pictureInRaster,
} from './geometry.mjs';
import {
  DITHER_OFFSETS,
  bandwidthSigma,
  lightResponse,
  sourceResponse,
  voltageReach,
} from './signal.mjs';
import { MIN_DEFLECTION, MIN_RASTER_DEFLECTION, normalizeControls } from './controls.mjs';
import {
  OVERSAMPLE,
  deflectedGain,
  deflectionLimits,
  deflectionMargin,
  gaussWeights,
  halationKernel,
  peakGain,
  samplesPerRow,
  spotGrowth,
  spotReach,
  spotSigma,
} from './beam.mjs';
import { ANTIALIAS, pitchPixels, screenHeightMm } from './screen.mjs';
import { DISPLAY_P3, MATRIX_ENTRIES, SRGB, phosphorToOutput } from './colour.mjs';
import {
  beamShader,
  WIRE_BOUND,
  HALO_BASE,
  HALO_BLUR,
  LIGHT,
  LIGHT_MAX_REACH,
  PLAIN,
  SPOT,
  VERTEX,
} from './shaders.mjs';
import { RGB_CHANNELS, SOURCE_LEVEL_BITS } from '../constants/crt.mjs';
import { OPAQUE, RGBA_BYTES } from '../constants/ppu.mjs';

// Full-screen quad as a triangle strip.
const QUAD_VERTICES = 4;
// RGBA alpha offset, and the rounding term of the 8-bit overlay blend.
const ALPHA = 3,
  BLEND_ROUNDING = 127;
// Bytes per 32-bit word in the frame comparison.
const WORD_BYTES = 4;

const OUTPUTS = new Set(['auto', 'srgb', 'display-p3']);

// Fixed loop bounds and slots in shaders.mjs. A profile beyond them would be
// truncated silently, so it is rejected before any GPU allocation.
const SHADER_LIMITS = { spotReach: 64, haloReach: 128, oversample: 16, wires: 2 };
const PREPARED_PROGRAMS = new WeakMap();
const PREPARE_FRAGMENTS = [PLAIN, LIGHT, SPOT, HALO_BASE, HALO_BLUR, HALO_BLUR];
// BEAM's texture unit for the output dither tile (units 0 to 2: spread, halo, widths).
const DITHER_UNIT = 3;
const COMPILE_POLL_MS = 16;

// KHR_parallel_shader_compile permits status polling without stalling rendering.
// https://registry.khronos.org/webgl/extensions/KHR_parallel_shader_compile/
export async function createCrtAsync(canvas, options) {
  const gl = crtContext(canvas);
  const parallel = gl?.getExtension('KHR_parallel_shader_compile');
  if (!parallel || !gl.getExtension('EXT_color_buffer_float')) return createCrt(canvas, options);
  const prepared = new Map();
  const linked = [];
  try {
    // BEAM is prepared in the variants of the requested monitor (beamVariant).
    const monitor = options?.monitor;
    const kernels = monitor && tubeKernels(options.source, monitor);
    const beam = monitor
      ? [false, ...(damped(monitor) ? [true] : [])].map((wires) =>
          beamVariant(kernels, monitorSurface(monitor), wires),
        )
      : [];
    for (const fragment of [...PREPARE_FRAGMENTS, ...beam]) {
      const handle = gl.createProgram();
      linked.push(handle);
      for (const [type, text] of [
        [gl.VERTEX_SHADER, VERTEX],
        [gl.FRAGMENT_SHADER, fragment],
      ]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, text);
        gl.compileShader(shader);
        gl.attachShader(handle, shader);
        gl.deleteShader(shader);
      }
      gl.linkProgram(handle);
      if (!prepared.has(fragment)) prepared.set(fragment, []);
      prepared.get(fragment).push(handle);
    }
    while (linked.some((handle) => !gl.getProgramParameter(handle, parallel.COMPLETION_STATUS_KHR)))
      await new Promise((resolve) => setTimeout(resolve, COMPILE_POLL_MS));
    for (const handle of linked)
      if (!gl.getProgramParameter(handle, gl.LINK_STATUS))
        throw Error('crt: ' + gl.getProgramInfoLog(handle));
    PREPARED_PROGRAMS.set(gl, prepared);
    return createCrt(canvas, options);
  } finally {
    PREPARED_PROGRAMS.delete(gl);
    // Adopted programs belong to the renderer; unused variants belong to this warmup.
    for (const handles of prepared.values()) for (const handle of handles) gl.deleteProgram(handle);
  }
}

export function createCrt(
  canvas,
  { source, monitor = null, enabled = true, output = 'auto', controls, reference = source } = {},
) {
  if (!OUTPUTS.has(output)) throw Error(`crt: unknown output ${output}`);
  const surface = monitorSurface(monitor);
  let kernels = monitor ? tubeKernels(source, monitor) : null;
  const gl = crtContext(canvas);
  const flat = gl ? null : canvas.getContext('2d');
  const tube = !!gl && !!monitor && !!gl.getExtension('EXT_color_buffer_float');

  // The tube writes Display P3 values only into a buffer tagged as P3.
  const tagged = !!gl && 'drawingBufferColorSpace' in gl;
  const wide =
    tube &&
    tagged &&
    (output === 'display-p3' ||
      (output === 'auto' && !!globalThis.matchMedia?.('(color-gamut: p3)').matches));
  const space = wide ? DISPLAY_P3 : SRGB;

  let on = tube && enabled;
  let layout = null;
  let last = null;
  let overlay = null;
  let composite = null;
  let displayed = null;
  // Copy of the bytes of the last draw() call, for skipping unchanged frames.
  let drawn = null;
  // H.SIZE and V.SIZE are controls in units of the reference source's factory picture:
  // the same value gives the same picture size on the screen for every source (the
  // 50/60 Hz switch), so slider travel, presets and limits agree. scaleOf converts a
  // control into the deflection of a source's own raster.
  const scaleOf = (profile) => {
    const own = pictureInRaster(profile, profile.standard),
      ref = pictureInRaster(reference, reference.standard);
    return { horizontalSize: ref.width / own.width, verticalSize: ref.height / own.height };
  };
  // Controls stop where the picture fills the usable screen (the same physical size
  // for every source); below, at MIN_DEFLECTION of the reference picture.
  const limitsOf = (profile) => {
    if (!monitor) return { horizontalSize: [1, 1], verticalSize: [1, 1] };
    const raw = deflectionLimits(profile, monitor),
      scale = scaleOf(profile),
      axis = (name) => {
        if (MIN_DEFLECTION * scale[name] < MIN_RASTER_DEFLECTION - 1e-9)
          throw Error(`crt: ${name} below the smallest raster deflection`);
        return [MIN_DEFLECTION, raw[name][1] / scale[name]];
      };
    return { horizontalSize: axis('horizontalSize'), verticalSize: axis('verticalSize') };
  };
  let limits = limitsOf(source);
  let settings = normalizeControls(controls, limits);
  // The deflection the current raster receives for the controls.
  let applied = settings;
  const deflectionFor = () => {
    // Without a monitor there is no raster to deflect.
    if (!monitor) return settings;
    const scale = scaleOf(source);
    return {
      ...settings,
      horizontalSize: settings.horizontalSize * scale.horizontalSize,
      verticalSize: settings.verticalSize * scale.verticalSize,
    };
  };
  let deflection = null;
  let destroyed = false;

  // Every GPU object created here, deleted again by destroy().
  const owned = [];
  const frame = gl && texture(gl, owned, gl.RGBA8, source.width, source.height);
  const plain = gl && program(gl, owned, PLAIN, { frame: 0, size: [source.width, source.height] });
  // Compiled tube programs per fragment, reused when setSource rebuilds the
  // source-dependent targets and uniforms (no recompilation on a switch).
  const programs = new Map();
  function programPool() {
    const used = new Map();
    return (fragment, values) => {
      const list = programs.get(fragment) ?? [];
      programs.set(fragment, list);
      const index = used.get(fragment) ?? 0;
      used.set(fragment, index + 1);
      if (index < list.length) {
        gl.useProgram(list[index]);
        set(gl, list[index], values);
        return list[index];
      }
      const made = program(gl, owned, fragment, values);
      list.push(made);
      return made;
    };
  }
  // Source-dependent tube targets, released by setSource and destroy().
  let tubeOwned = [];
  const build = () =>
    tubePasses(gl, tubeOwned, programPool(), source, monitor, kernels, space, surface);
  let passes = tube ? build() : null;

  if (!gl) {
    canvas.width = source.width;
    canvas.height = source.height;
  }

  // Changing the tag may reallocate the drawing buffer; callers redraw afterwards.
  function useColourSpace() {
    const name = on ? space.name : SRGB.name;
    if (tagged && gl.drawingBufferColorSpace !== name) gl.drawingBufferColorSpace = name;
  }

  // Deflection: the fixed-mm spot and halo sigmas in source units, and the
  // light gain, follow H.SIZE and V.SIZE. Targets and margins are sized for
  // MIN_RASTER_DEFLECTION (beam.mjs), so only uniforms change.
  function deflect() {
    if (!tube) return;
    const spot = spotSigma(source, monitor, applied),
      halo = halationKernel(source, monitor, applied),
      spotSamples = spot.pixels * OVERSAMPLE;
    deflection = {
      // With spot growth the reach covers the spot at the largest current.
      spot: {
        sigma: spotSamples,
        reach: spotReach(spotSamples, kernels.growth),
      },
      lines: spot.lines,
      gain: deflectedGain(source, monitor, applied),
      haloX: { sigma: halo.x, reach: gaussWeights(halo.x).reach },
      haloY: { sigma: halo.y, reach: gaussWeights(halo.y).reach },
    };
  }

  function apply() {
    useColourSpace();
    applied = deflectionFor();
    deflect();
    layout = outputLayout(source, source.standard, monitor, on, applied);
    // The surround keeps its zoom across a source switch: it fits the reference
    // source's factory picture; factory is the current source's (bezel.mjs).
    if (on && layout.reference) {
      layout.factory = layout.reference;
      if (reference !== source)
        layout.reference = outputLayout(reference, reference.standard, monitor, true).reference;
    }
    canvas.style.aspectRatio = String(layout.aspect);
    canvas.style.imageRendering = gl ? '' : 'pixelated';
  }

  function render() {
    if (!last || destroyed) return;
    if (!gl) {
      const bytes = new Uint8ClampedArray(
        displayed.buffer,
        displayed.byteOffset,
        displayed.byteLength,
      );
      flat.putImageData(new ImageData(bytes, source.width, source.height), 0, 0);
      return;
    }
    const p = layout.picture;
    const picture = [p.x, p.y, p.width, p.height];
    if (!on) {
      pass(plain, null, frame, { picture });
      return;
    }
    const { light, spread, halo, beam, ditherTile } = passes;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, light.response.texture);
    pass(light.program, light, frame, settings);
    pass(spread.program, spread, light, deflection.spot);
    // Without halation BEAM skips its halo reads; any complete texture serves.
    let scattered = frame;
    if (halo) {
      pass(halo.base.program, halo.base, light);
      pass(halo.wide.program, halo.wide, halo.base, deflection.haloX);
      pass(halo.out.program, halo.out, halo.wide, deflection.haloY);
      scattered = halo.out;
    }
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, scattered.texture);
    // Without spot growth BEAM reads no widths; any complete texture serves.
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, (spread.second ?? frame).texture);
    gl.activeTexture(gl.TEXTURE0 + DITHER_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, ditherTile.texture);
    const values = {
      picture,
      sigma: deflection.lines,
      gain: deflection.gain,
      outputSize: [canvas.width, canvas.height],
      // Output pixel width in source pixels and height in raster lines.
      footprint: [
        source.width / (p.width * canvas.width),
        source.height / (p.height * canvas.height),
      ],
      pitch: pitchPixels(monitor, canvas.width),
      wires: wireUniform(monitor, canvas.height),
    };
    // The rows within the damper wires' reach take the program with wires,
    // all others the cheaper one without; both give the same bytes there.
    const bands = wireBands(surface, values.wires);
    if (!bands.length) {
      pass(beam.bare, null, spread, values);
      return;
    }
    gl.enable(gl.SCISSOR_TEST);
    let row = 0;
    for (const [first, end] of bands) {
      if (first > row) {
        gl.scissor(0, row, canvas.width, first - row);
        pass(beam.bare, null, spread, values);
      }
      gl.scissor(0, first, canvas.width, end - first);
      pass(beam.wired, null, spread, values);
      row = end;
    }
    if (row < canvas.height) {
      gl.scissor(0, row, canvas.width, canvas.height - row);
      pass(beam.bare, null, spread, values);
    }
    gl.disable(gl.SCISSOR_TEST);
  }

  // One full-target draw; input is bound to texture unit 0.
  function pass(use, into, input, values = {}) {
    gl.useProgram(use);
    set(gl, use, values);
    gl.bindFramebuffer(gl.FRAMEBUFFER, into ? into.framebuffer : null);
    gl.viewport(0, 0, into ? into.width : canvas.width, into ? into.height : canvas.height);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, input.texture);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, QUAD_VERTICES);
  }

  function alive() {
    if (destroyed) throw Error('crt: renderer was destroyed');
  }

  // Composite UI into the input signal without changing the retained game
  // frame. The normal game path uploads last directly and performs no copy.
  function upload() {
    if (!last) return;
    displayed = last;
    if (overlay) {
      composite ??= new Uint8Array(last.length);
      for (let i = 0; i < last.length; i += RGBA_BYTES) {
        const alpha = overlay[i + ALPHA],
          remaining = OPAQUE - alpha;
        for (let c = 0; c < RGB_CHANNELS; c++)
          composite[i + c] = Math.floor(
            (overlay[i + c] * alpha + last[i + c] * remaining + BLEND_ROUNDING) / OPAQUE,
          );
        composite[i + ALPHA] = OPAQUE;
      }
      displayed = composite;
    }
    if (!gl) return;
    gl.bindTexture(gl.TEXTURE_2D, frame.texture);
    const bytes = new Uint8Array(displayed.buffer, displayed.byteOffset, displayed.byteLength);
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      0,
      0,
      source.width,
      source.height,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      bytes,
    );
  }

  // Canvas device pixels follow its displayed size.
  const resized = new ResizeObserver(([entry]) => {
    const box = entry.devicePixelContentBoxSize?.[0];
    const width = box ? box.inlineSize : Math.round(entry.contentRect.width * devicePixelRatio);
    const height = box ? box.blockSize : Math.round(entry.contentRect.height * devicePixelRatio);
    if (!gl || !width || !height || (width === canvas.width && height === canvas.height)) return;
    canvas.width = width;
    canvas.height = height;
    render();
  });
  resized.observe(canvas);
  apply();

  return {
    available: tube,
    monitor,
    // Tube output colour space ('srgb' or 'display-p3', colour.mjs). Plain
    // output is always sRGB.
    output: space.name,
    // Current source profile (setSource).
    get profile() {
      return source;
    },
    // Switch the source profile, for example the console's 50/60 Hz switch:
    // same picture size, other clock and raster. Kernels and targets follow;
    // compiled programs, controls (clamped to the new limits) and the last
    // frame stay, and the picture is redrawn at once.
    setSource(next) {
      alive();
      if (next === source) return;
      if (next.width !== source.width || next.height !== source.height)
        throw Error('crt: a source switch must keep the picture size');
      const nextKernels = monitor ? tubeKernels(next, monitor) : null;
      source = next;
      kernels = nextKernels;
      limits = limitsOf(source);
      settings = normalizeControls(settings, limits);
      if (tube) {
        for (const release of tubeOwned) release();
        tubeOwned = [];
        passes = build();
      }
      apply();
      render();
    },
    get enabled() {
      return on;
    },
    // Output aspect ratio and source picture position (geometry.mjs).
    get layout() {
      return layout;
    },
    // Beam spot size in line spacings and source pixels at the current
    // deflection (beam.mjs).
    get spot() {
      return tube ? spotSigma(source, monitor, applied) : null;
    },
    // Controls; H.SIZE and V.SIZE in units of the reference factory picture.
    get controls() {
      return { ...settings };
    },
    // The deflection sizes the current raster receives (tubeReference takes these).
    get deflection() {
      return { ...applied };
    },
    // Control bounds of H.SIZE and V.SIZE, the same for every source.
    get limits() {
      return {
        horizontalSize: [...limits.horizontalSize],
        verticalSize: [...limits.verticalSize],
      };
    },
    setControls(value) {
      const before = settings;
      settings = normalizeControls({ ...settings, ...value }, limits);
      if (
        settings.horizontalSize !== before.horizontalSize ||
        settings.verticalSize !== before.verticalSize
      )
        apply();
      render();
    },
    setEnabled(value) {
      if (!tube || on === !!value) return;
      on = !!value;
      apply();
      render();
    },
    // The array is kept without copying for redraws; callers must not reuse
    // it for another frame while it is the last one drawn. A frame whose bytes
    // equal the previous draw leaves the canvas showing its unchanged picture:
    // no upload or GPU pass runs. A private copy makes the comparison hold
    // even if a caller refills the same array. Resizes, controls and overlays
    // redraw themselves.
    draw(pixels) {
      alive();
      if (pixels.length !== source.width * source.height * RGBA_BYTES)
        throw Error('crt: picture size does not match source profile');
      last = pixels;
      if (drawn && samePixels(pixels, drawn)) {
        if (!overlay) displayed = pixels;
        return;
      }
      (drawn ??= new Uint8Array(pixels.length)).set(pixels);
      upload();
      render();
    },
    // Straight-alpha RGBA UI in source coordinates, blended before the tube.
    // null restores the unmodified frame. The caller owns this retained view.
    setOverlay(pixels) {
      alive();
      if (pixels !== null && pixels.length !== source.width * source.height * RGBA_BYTES)
        throw Error('crt: overlay size does not match source profile');
      overlay = pixels;
      upload();
      render();
    },
    // Last submitted source frame (tests and screenshots).
    source() {
      return last;
    },
    // Output bytes in device pixels, rows from the top (redraws the last
    // frame). Values are in the drawing buffer's colour space.
    snapshot() {
      alive();
      if (!gl) return flat.getImageData(0, 0, canvas.width, canvas.height).data;
      render();
      const row = canvas.width * RGBA_BYTES;
      const out = new Uint8Array(row * canvas.height);
      gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, out);
      const flipped = new Uint8Array(out.length);
      for (let y = 0; y < canvas.height; y++)
        flipped.set(
          out.subarray((canvas.height - 1 - y) * row, (canvas.height - y) * row),
          y * row,
        );
      return flipped;
    },
    toSource(clientX, clientY) {
      const box = canvas.getBoundingClientRect();
      // Percentage layouts (the monitor bezel) can have fractional CSS sizes;
      // clientWidth/Height alone round them and shift the mouse hit position.
      const width = box.width - (canvas.offsetWidth - canvas.clientWidth);
      const height = box.height - (canvas.offsetHeight - canvas.clientHeight);
      return outputToSource(
        layout,
        source,
        (clientX - box.left - canvas.clientLeft) / width,
        (clientY - box.top - canvas.clientTop) / height,
      );
    },
    // Frees every owned GPU object and stops resize tracking; idempotent.
    destroy() {
      if (destroyed) return;
      destroyed = true;
      last = null;
      overlay = composite = displayed = drawn = null;
      resized.disconnect();
      if (!gl) return;
      for (const release of tubeOwned) release();
      for (const release of owned) release();
      owned.length = 0;
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

// Byte equality of two frames; whole words where both views are aligned.
export function samePixels(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  if (a === b) return true;
  const words = a.byteOffset % WORD_BYTES === 0 && b.byteOffset % WORD_BYTES === 0;
  if (words) {
    const length = a.byteLength / WORD_BYTES;
    const left = new Uint32Array(a.buffer, a.byteOffset, length),
      right = new Uint32Array(b.buffer, b.byteOffset, length);
    for (let i = 0; i < length; i++) if (left[i] !== right[i]) return false;
    return true;
  }
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

// Kernel sizes derived from the profiles, checked against SHADER_LIMITS.
function tubeKernels(source, monitor) {
  const limit = (name, value, max) => {
    if (!(value <= max)) throw Error(`crt: ${name} ${value} exceeds shader limit ${max}`);
  };
  const bits = source.levelBits ?? SOURCE_LEVEL_BITS;
  if (!Number.isInteger(bits) || bits < 1 || bits > SOURCE_LEVEL_BITS)
    throw Error(`crt: levelBits ${bits} must be an integer from 1 to ${SOURCE_LEVEL_BITS}`);
  if (!Number.isInteger(OVERSAMPLE) || OVERSAMPLE < 1)
    throw Error(`crt: OVERSAMPLE ${OVERSAMPLE} must be a positive integer`);
  limit('OVERSAMPLE', OVERSAMPLE, SHADER_LIMITS.oversample);
  const sigma = bandwidthSigma(source, monitor);
  const response = sourceResponse(source, monitor);
  const lightReach = voltageReach(sigma, response.tau);
  limit('light reach', lightReach, LIGHT_MAX_REACH);
  const spot = spotSigma(source, monitor);
  const growth = spotGrowth(source, monitor);
  const spotKernelReach = spotReach(spot.pixels * OVERSAMPLE, growth);
  // The smallest deflection has the widest kernels in source units.
  const narrowest = { horizontalSize: MIN_RASTER_DEFLECTION, verticalSize: MIN_RASTER_DEFLECTION };
  const widestSpot = spotSigma(source, monitor, narrowest);
  limit('spot reach', spotReach(widestSpot.pixels * OVERSAMPLE, growth), SHADER_LIMITS.spotReach);
  const halo = halationKernel(source, monitor);
  const widestHalo = halationKernel(source, monitor, narrowest);
  const haloReach = halo.energy ? [gaussWeights(halo.x).reach, gaussWeights(halo.y).reach] : null;
  if (halo.energy)
    for (const sigma of [widestHalo.x, widestHalo.y])
      limit('halo reach', gaussWeights(sigma).reach, SHADER_LIMITS.haloReach);
  limit('damper wire count', monitor.damperWires?.positions.length ?? 0, SHADER_LIMITS.wires);
  const margin = deflectionMargin(source, monitor, sigma, response.tau);
  return {
    bits,
    sigma,
    response,
    lightReach,
    margin,
    spot,
    spotReach: spotKernelReach,
    growth,
    halo,
    haloReach,
  };
}

// Float targets and programs of the tube (shaders.mjs, pass order there).
// The three halo passes and their targets exist only with nonzero energy.
function tubePasses(gl, owned, make, source, monitor, kernels, space, surface) {
  const { bits, sigma, response, lightReach, margin, spot, spotReach, growth, halo, haloReach } =
    kernels;
  // Spot growth uniforms (beam.mjs spotGrowth); growth 0 keeps a fixed spot.
  const grown = {
    growth: growth.perLight,
    growthNorm: growth.norm,
    maxLight: growth.maxLight,
    spotScaleMax: growth.maxScale,
  };
  const size = [source.width, source.height];
  const haloMargin = [halo.marginX, halo.marginY];
  const count = samplesPerRow(source, margin);

  // Passes 1 and 2: light and spot samples along each source line.
  const light = target(gl, owned, count, source.height);
  const table = lightResponse({
    sigma,
    tau: response.tau,
    reach: lightReach,
    count,
    margin,
    oversample: OVERSAMPLE,
    width: source.width,
  });
  light.response = texture(gl, owned, gl.RGBA32F, table.width, table.height);
  gl.texSubImage2D(
    gl.TEXTURE_2D,
    0,
    0,
    0,
    table.width,
    table.height,
    gl.RGBA,
    gl.FLOAT,
    table.data,
  );
  light.program = make(LIGHT, {
    frame: 0,
    response: 1,
    size,
    sourceGain: response.gain,
    reach: lightReach,
    levelDivisor: 1 << (SOURCE_LEVEL_BITS - bits),
    levelSteps: (1 << bits) - 1,
    gamma: monitor.gamma,
    oversample: OVERSAMPLE,
    margin,
  });
  // With spot growth SPOT also writes the mean squared spot scales.
  const spread = target(gl, owned, count, source.height, growth.perLight !== 0);
  spread.program = make(SPOT, {
    light: 0,
    sigma: spot.pixels * OVERSAMPLE,
    reach: spotReach,
    ...grown,
  });

  // Halation: mean per source pixel, then horizontal and vertical Gaussians.
  let scattered = null;
  if (haloReach) {
    const base = target(gl, owned, halo.width, halo.height);
    base.program = make(HALO_BASE, {
      light: 0,
      size,
      haloMargin,
      oversample: OVERSAMPLE,
      margin,
    });
    const wide = target(gl, owned, halo.width, halo.height);
    wide.program = make(HALO_BLUR, {
      image: 0,
      sigma: halo.x,
      reach: haloReach[0],
      direction: [1, 0],
    });
    const out = target(gl, owned, halo.width, halo.height);
    out.program = make(HALO_BLUR, {
      image: 0,
      sigma: halo.y,
      reach: haloReach[1],
      direction: [0, 1],
    });
    scattered = { base, wide, out };
  }

  const none = { x: [0, 0, 0, 0], y: [0, 0, 0, 0] };
  const red = monitor.convergence?.red ?? none;
  const blue = monitor.convergence?.blue ?? none;
  const beamValues = {
    spread: 0,
    halo: 1,
    widths: 2,
    size,
    sigma: spot.lines,
    gain: peakGain(spot.lines),
    oversample: OVERSAMPLE,
    margin,
    antialias: ANTIALIAS,
    colour: phosphorToOutput(monitor.phosphor, monitor.white, space),
    screenMm: [monitor.screenWidthMm, screenHeightMm(monitor)],
    curvature: [surface?.radius ?? 0, surface?.distance ?? 0],
    haloMargin,
    haloEnergy: halo.energy,
    // Dithered 8-bit output step (signal.mjs outputByte) with its tile.
    dither: 1,
    ditherTile: DITHER_UNIT,
    ...grown,
    redX: red.x,
    redY: red.y,
    blueX: blue.x,
    blueY: blue.y,
  };
  const beam = {
    bare: make(beamVariant(kernels, surface, false), beamValues),
    wired: damped(monitor) ? make(beamVariant(kernels, surface, true), beamValues) : null,
  };
  const side = Math.sqrt(DITHER_OFFSETS.length);
  const ditherTile = texture(gl, owned, gl.R32F, side, side);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, side, side, gl.RED, gl.FLOAT, DITHER_OFFSETS);
  return { light, spread, halo: scattered, beam, ditherTile };
}

// BEAM specialised to the profile's fixed features (shaders.mjs beamShader);
// they depend on the monitor only, so a source switch keeps the programs.
// wires selects the variant for rows within the damper wires' reach.
const beamVariant = (kernels, surface, wires) =>
  beamShader({
    growth: kernels.growth.perLight !== 0,
    halo: !!kernels.halo.energy,
    curved: (surface?.radius ?? 0) > 0,
    wires,
  });

// Whether the monitor has damper wires; only then is the wired BEAM made.
const damped = (monitor) =>
  (monitor.damperWires?.widthMm ?? 0) > 0 && monitor.damperWires.positions.length > 0;

// Output rows, counted from the bottom as gl.scissor counts them, in which
// BEAM may need its damper-wire terms: [first, end) pairs in ascending order.
// Outside them every pixel's wire bound (shaders.mjs main, wireBound) stays
// below WIRE_BOUND, where wiredLine returns the bare line in both variants.
// A pixel at output row r (from the top, centre r + 0.5) on a column with
// surface scale t lies |r + 0.5 - c| from wire k at c = H / 2 + (f_k - 0.5) H / t,
// in the units of the shader's sampled rows; its bound is (W / t) times the
// sum of both wires' Gaussian densities (sigma ANTIALIAS) at that distance
// less half a row. t is monotonic in the column (geometry.mjs), so the
// screen centre and edge bound it. Each density stays below a quarter of the
// bound at the smallest t; one more row on each side absorbs rounding.
export function wireBands(surface, [firstWire, secondWire, width, height]) {
  if (!(width > 0)) return [];
  const scales = surface ? [0.5, 1].map((u) => outputToSurface({ surface }, u, 0.5).scaleY) : [1];
  const smallest = Math.min(...scales);
  const density = (WIRE_BOUND / 4) * (smallest / width);
  const reach =
    ANTIALIAS * Math.sqrt(2 * Math.log(1 / (density * ANTIALIAS * Math.sqrt(2 * Math.PI))));
  const bands = [];
  for (const position of [firstWire, secondWire]) {
    const centres = scales.map((t) => height / 2 + ((position - 0.5) * height) / t);
    const top = Math.floor(Math.min(...centres) - reach - 1) - 1;
    const bottom = Math.ceil(Math.max(...centres) + reach) + 1;
    const first = Math.max(0, height - 1 - bottom);
    const end = Math.min(height, height - top);
    if (first < end) bands.push([first, end]);
  }
  bands.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const band of bands) {
    const last = merged.at(-1);
    if (last && band[0] <= last[1]) last[1] = Math.max(last[1], band[1]);
    else merged.push([...band]);
  }
  return merged;
}

// BEAM wires uniform: two positions (fractions of screen height), shared
// width and full height, both in output pixels. An unused slot sits one
// screen height above the top, where its Gaussian underflows to zero.
export function wireUniform(monitor, height) {
  const wires = monitor.damperWires;
  if (!wires) return [0, 0, 0, height];
  const [first = -1, second = -1] = wires.positions;
  return [first, second, (wires.widthMm / screenHeightMm(monitor)) * height, height];
}

function texture(gl, owned, format, width, height) {
  const handle = gl.createTexture();
  owned.push(() => gl.deleteTexture(handle));
  gl.bindTexture(gl.TEXTURE_2D, handle);
  gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height);
  for (const name of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
    gl.texParameteri(gl.TEXTURE_2D, name, gl.NEAREST);
  for (const name of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
    gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE);
  return { texture: handle, width, height };
}

// RGBA16F intermediate render target. With second, a second RGBA16F texture
// of the same size is attached as draw buffer 1 (into.second).
function target(gl, owned, width, height, second = false) {
  const into = texture(gl, owned, gl.RGBA16F, width, height);
  const framebuffer = gl.createFramebuffer();
  owned.push(() => gl.deleteFramebuffer(framebuffer));
  into.framebuffer = framebuffer;
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, into.texture, 0);
  if (second) {
    into.second = texture(gl, owned, gl.RGBA16F, width, height);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT1,
      gl.TEXTURE_2D,
      into.second.texture,
      0,
    );
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
  }
  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (status !== gl.FRAMEBUFFER_COMPLETE) throw Error('crt: incomplete float target');
  return into;
}

// Linked program with initial uniforms. Shaders are deleted after linking;
// the program keeps what it needs.
function program(gl, owned, fragment, values) {
  const prepared = PREPARED_PROGRAMS.get(gl)?.get(fragment)?.shift();
  if (prepared) {
    owned.push(() => gl.deleteProgram(prepared));
    gl.useProgram(prepared);
    set(gl, prepared, values);
    return prepared;
  }
  const linked = gl.createProgram();
  owned.push(() => gl.deleteProgram(linked));
  const shaders = [];
  for (const [type, text] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, fragment],
  ]) {
    const shader = gl.createShader(type);
    shaders.push(shader);
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
      throw Error('crt: ' + gl.getShaderInfoLog(shader));
    gl.attachShader(linked, shader);
  }
  gl.linkProgram(linked);
  for (const shader of shaders) {
    gl.detachShader(linked, shader);
    gl.deleteShader(shader);
  }
  if (!gl.getProgramParameter(linked, gl.LINK_STATUS))
    throw Error('crt: ' + gl.getProgramInfoLog(linked));
  gl.useProgram(linked);
  set(gl, linked, values);
  return linked;
}

// Named uniforms: nine values as a row-major mat3, other lists as vectors;
// scalars follow the uniform's declared type in the linked program (samplers
// and ints as integers, floats as floats), so no name list can drift from the
// shaders. Inactive or unknown names are skipped.
const UNIFORM_TYPES = new WeakMap();
function uniformTypes(gl, linked) {
  let types = UNIFORM_TYPES.get(linked);
  if (types) return types;
  types = new Map();
  const count = gl.getProgramParameter(linked, gl.ACTIVE_UNIFORMS);
  for (let index = 0; index < count; index++) {
    const { name, type } = gl.getActiveUniform(linked, index);
    types.set(name, type);
  }
  UNIFORM_TYPES.set(linked, types);
  return types;
}
function set(gl, linked, values) {
  const types = uniformTypes(gl, linked);
  for (const [name, value] of Object.entries(values)) {
    const type = types.get(name);
    if (type === undefined) continue;
    const at = gl.getUniformLocation(linked, name);
    if (value.length === MATRIX_ENTRIES) gl.uniformMatrix3fv(at, true, value);
    else if (Array.isArray(value)) gl[`uniform${value.length}f`](at, ...value);
    else if (type === gl.FLOAT) gl.uniform1f(at, value);
    else gl.uniform1i(at, value);
  }
}
