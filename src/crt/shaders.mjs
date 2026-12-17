// CRT shaders (docs/CRT-FILTER.md). References: signal.mjs (voltage/light),
// beam.mjs (spot/halo), screen.mjs (grille/wires) and colour.mjs (output).
// Intermediate textures contain linear values, including light above one.
// Profile assumptions remain separate from these sampling approximations.
import { BOX_MINIMUM, LINE_REACH, REACH_TOLERANCE } from './beam.mjs';

export const LIGHT_MAX_REACH = 64;
// Upper bound of a pixel's wire shadow density below which BEAM leaves the
// damper wires out (wiredLine; crt.mjs wireBands keeps such rows outside).
export const WIRE_BOUND = 1e-8;

// GLSL literal of a JS number; integers keep a decimal point.
const glslFloat = (value) => (Number.isInteger(value) ? value.toFixed(1) : String(value));

// Same rational approximation as signal.mjs erf (maximum error 1.5e-7).
const ERF = `float erf(float x) {
  float a = abs(x), t = 1.0 / (1.0 + 0.3275911 * a);
  return sign(x) * (1.0 - ((((
    1.061405429 * t - 1.453152027) * t + 1.421413741) * t
    - 0.284496736) * t + 0.254829592) * t * exp(-a * a));
}
`;

// Output dither, identical to signal.mjs outputByte: floor(255 * value +
// offset) / 255 with the pixel's offset from the repeated blue-noise tile
// (ditherTile, signal.mjs DITHER_OFFSETS in its red channel), shared by all
// channels. pixel counts rows from the top. dither 0 (the uniform default)
// returns the value as is and reads no tile. A program may fix the choice
// beforehand with #define OUTPUT_DITHER true or false (beamShader).
export const DITHER = `uniform float dither;
uniform sampler2D ditherTile;
#ifndef OUTPUT_DITHER
#define OUTPUT_DITHER (dither != 0.0)
#endif
vec3 quantize(vec3 encoded, ivec2 pixel) {
  if (!OUTPUT_DITHER) return encoded;
  float offset = texelFetch(ditherTile, pixel % textureSize(ditherTile, 0), 0).r;
  return floor(clamp(encoded, 0.0, 1.0) * 255.0 + offset) / 255.0;
}
`;

// Spot growth with beam current, as beam.mjs spotGrowth/spotScale. growth 0
// (the uniform default) is the fixed spot; spotScaleMax bounds the reaches.
const GROWTH = `uniform float growth, growthNorm, maxLight, spotScaleMax;
// Squared spot scale at a light (beam.mjs spotScale squared).
vec3 spotSquare(vec3 light) {
  return (1.0 + growth * clamp(light, 0.0, maxLight)) * growthNorm;
}
// Energy-weighted mean squared spot scale, moment / energy, held inside the
// range of spotSquare (beam.mjs meanSpotSquare); no light gives the dim spot.
vec3 meanSquare(vec3 energy, vec3 moment) {
  return clamp(moment / max(energy, vec3(1e-30)), vec3(growthNorm),
    vec3((1.0 + growth * maxLight) * growthNorm));
}
`;

// Full-target rectangle. Final picture coordinates start at the top left.
// Intermediate passes address data rows directly through gl_FragCoord.
export const VERTEX = `#version 300 es
out vec2 position;

void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  position = vec2(corner.x, 1.0 - corner.y);
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}
`;

// Plain output: nearest source pixel, black outside the picture.
export const PLAIN = `#version 300 es
precision highp float;
uniform sampler2D frame;
uniform vec4 picture;
uniform vec2 size;
in vec2 position;
out vec4 color;

void main() {
  vec2 at = (position - picture.xy) / picture.zw;
  if (any(lessThan(at, vec2(0.0))) || any(greaterThanEqual(at, vec2(1.0)))) {
    color = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  color = vec4(texelFetch(frame, ivec2(at * size), 0).rgb, 1.0);
}
`;

// Light per source row: held DAC levels, Gaussian electronics, monitor controls
// and gun characteristic. margin is in source pixels. Each output texel is a
// point sample, not the integral over a final horizontal output pixel. The
// RC/Gaussian interval weights come precomputed from the response texture
// (signal.mjs lightResponse), with the same sigma-derived reach as lineVoltage.
// Profiles beyond LIGHT_MAX_REACH are rejected before allocating GPU resources.
export const LIGHT = `#version 300 es
precision highp float;
uniform sampler2D frame, response;
uniform vec2 size;
uniform float levelDivisor, levelSteps, gamma, oversample, margin;
uniform float brightness, contrast;
uniform float sourceGain;
uniform int reach;
out vec4 color;

vec3 voltage(int x, int row) {
  if (x < 0 || x >= int(size.x)) return vec3(0.0);
  vec3 encoded = texelFetch(frame, ivec2(x, row), 0).rgb;
  return floor(floor(encoded * 255.0 + 0.5) / levelDivisor) / levelSteps;
}

// Held-interval weights and picture coverage of this sample column, from
// signal.mjs lightResponse: entry i lies in texel row i / 4, lane i % 4.
float weight(int column, int entry) {
  return texelFetch(response, ivec2(column, entry >> 2), 0)[entry & 3];
}

void main() {
  int row = int(gl_FragCoord.y), column = int(gl_FragCoord.x);
  float x = gl_FragCoord.x / oversample - margin;
  int first = int(floor(x)) - reach;
  vec3 filtered = vec3(0.0);
  // The finite sum retains truncation and blanking losses.
  for (int offset = 0; offset <= ${2 * LIGHT_MAX_REACH}; offset++) {
    if (offset > 2 * reach) break;
    filtered += voltage(first + offset, row) * weight(column, offset);
  }
  float coverage = weight(column, 2 * reach + 1);
  vec3 drive = max(sourceGain * filtered + brightness * coverage, vec3(0.0));
  color = vec4(contrast * pow(drive, vec3(gamma)), 1.0);
}
`;

// Horizontal spot over light samples. sigma is in oversampled texels.
// reach must fit the 64-texel cap. Normalize over full kernel support,
// including weights whose samples fall outside the texture (zero there).
// With spot growth the second target receives each channel's mean squared
// spot scale of the spread light (meanSquare), for BEAM's vertical spot.
export const SPOT = `#version 300 es
precision highp float;
uniform sampler2D light;
uniform float sigma;
uniform int reach;
${GROWTH}
layout(location = 0) out vec4 color;
layout(location = 1) out vec4 widths;

// Spot growth (beam.mjs grownSpotWeight): each sample spreads with the normal
// density of its own current's spot; the reach covers five sigmas of the
// largest spot. With k = 1 / (2 s^2) the weight is exp(-m^2 k) * sqrt(k / pi).
// moment sums each sample's spread light times its squared spot scale.
vec3 grown(ivec2 at, int count, out vec3 moment) {
  vec3 sum = vec3(0.0);
  moment = vec3(0.0);
  float scale = 0.5 / (sigma * sigma);
  for (int k = 0; k <= 128; k++) {
    if (k > 2 * reach) break;
    int offset = k - reach, x = at.x + offset;
    if (x < 0 || x >= count) continue;
    vec3 value = texelFetch(light, ivec2(x, at.y), 0).rgb;
    vec3 square = spotSquare(value);
    vec3 inverse = scale / square;
    vec3 spread = value * exp(-float(offset * offset) * inverse) * sqrt(inverse * 0.3183098861837907);
    sum += spread;
    moment += spread * square;
  }
  return sum;
}

void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  int count = textureSize(light, 0).x;
  widths = vec4(1.0);
  if (growth != 0.0) {
    vec3 moment;
    vec3 energy = grown(at, count, moment);
    color = vec4(energy, 1.0);
    widths = vec4(meanSquare(energy, moment), 1.0);
    return;
  }
  vec3 sum = vec3(0.0);
  float total = 0.0;
  // Only offsets -reach..reach, in ascending order: the constant bound is the
  // shader cap, the break ends the loop at the actual reach.
  for (int k = 0; k <= 128; k++) {
    if (k > 2 * reach) break;
    int offset = k - reach;
    float weight = exp(-float(offset * offset) / (2.0 * sigma * sigma));
    total += weight;
    int x = at.x + offset;
    if (x >= 0 && x < count) {
      sum += weight * texelFetch(light, ivec2(x, at.y), 0).rgb;
    }
  }
  color = vec4(sum / total, 1.0);
}
`;

// Halo base: average pre-spot light over each source-pixel column. The light
// texture's margin is excluded; the larger halo target has its own zero border.
// oversample must be a positive integer at most 16 (currently eight).
export const HALO_BASE = `#version 300 es
precision highp float;
uniform sampler2D light;
uniform vec2 size, haloMargin;
uniform float oversample, margin;
out vec4 color;

void main() {
  ivec2 at = ivec2(gl_FragCoord.xy) - ivec2(haloMargin);
  vec3 sum = vec3(0.0);
  if (at.x >= 0 && at.x < int(size.x) && at.y >= 0 && at.y < int(size.y)) {
    int first = (at.x + int(margin)) * int(oversample);
    for (int sampleIndex = 0; sampleIndex < 16; sampleIndex++) {
      if (sampleIndex >= int(oversample)) break;
      sum += texelFetch(light, ivec2(first + sampleIndex, at.y), 0).rgb;
    }
    sum /= oversample;
  }
  color = vec4(sum, 1.0);
}
`;

// Separable halo blur; sigma is in texels, direction is [1,0] or [0,1].
// reach must fit the 128-texel cap. Preserve zero-border losses as for SPOT.
export const HALO_BLUR = `#version 300 es
precision highp float;
uniform sampler2D image;
uniform float sigma;
uniform int reach;
uniform vec2 direction;
out vec4 color;

void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  ivec2 size = textureSize(image, 0), step = ivec2(direction);
  vec3 sum = vec3(0.0);
  float total = 0.0;
  // Only offsets -reach..reach, in ascending order, as in SPOT.
  for (int k = 0; k <= 256; k++) {
    if (k > 2 * reach) break;
    int offset = k - reach;
    float weight = exp(-float(offset * offset) / (2.0 * sigma * sigma));
    total += weight;
    ivec2 sampleAt = at + step * offset;
    if (sampleAt.x >= 0 && sampleAt.y >= 0 && sampleAt.x < size.x && sampleAt.y < size.y) {
      sum += weight * texelFetch(image, sampleAt, 0).rgb;
    }
  }
  color = vec4(sum / total, 1.0);
}
`;

// Final output: average beam*grille*wire transmission plus additive halo over
// the output pixel's area, then colour conversion, sRGB transfer (also used
// by Display P3) and, with dither 1, the dithered 8-bit output step. gain normalizes the bare white line
// centre at zero footprint, not the final masked picture. footprint is the
// output pixel's width in source pixels and height in raster lines.
// Convergence is in mm on the full usable screen. Grille/wires stay fixed.
// Same sampling as beam.mjs/area.mjs. Convergence remains a centre translation.
// Loops visit
// only overlapping samples and are bounded by the actual texture dimensions.
export const BEAM = `#version 300 es
precision highp float;
// Profile features, decided by uniforms unless beamShader fixed them.
#ifndef BEAM_GROWTH
#define BEAM_GROWTH (growth != 0.0)
#endif
#ifndef BEAM_HALO
#define BEAM_HALO (haloEnergy != 0.0)
#endif
#ifndef BEAM_CURVED
#define BEAM_CURVED (curvature.x > 0.0)
#endif
// false: the drawn rows lie outside every damper wire's reach (crt.mjs wireBands).
#ifndef BEAM_WIRES
#define BEAM_WIRES true
#endif
// widths: SPOT's mean squared spot scales, read only with spot growth.
uniform sampler2D spread, halo, widths;
uniform vec4 picture;
uniform vec2 size, screenMm, haloMargin;
uniform vec2 footprint;
vec2 sampleFootprint;
uniform float sigma, gain, oversample, margin, pitch, antialias, haloEnergy;
${GROWTH}
// Vertical spot sigma of the row being summed: sigma, or with spot growth
// sigma times the root of the box's mean squared spot scale (set in beam()).
float rowSigma;
float samplePitch;
uniform vec2 curvature, outputSize;
uniform mat3 colour;
uniform vec4 redX, redY, blueX, blueY;
// Two positions as screen-height fractions, width in output pixels, height
// in output pixels. The renderer must provide exactly this two-wire layout.
uniform vec4 wires;
vec4 sampleWires;
in vec2 position;
out vec4 color;

// Finite Gaussian-windowed series, not an exact positive convolution.
// Harmonic cutoff and output scaling can leave residual ripple/ringing.
vec2 maskMoments(float channel, float x, float first, float last) {
  if (last <= first) return vec2(0.0);
  float halfWidth = 0.5 * (last - first), middle = 0.5 * (first + last);
  vec2 sum = vec2(1.0 / 3.0, 0.0);
  for (int harmonic = 1; harmonic <= 16; harmonic++) {
    float frequency = float(harmonic) / samplePitch;
    float weight = exp(-19.739208802178716 * antialias * antialias * frequency * frequency);
    if (weight < 1e-4) break;
    float omega = 6.283185307179586 * frequency;
    float z = omega * halfWidth, z2 = z * z;
    float sinc, moment;
    if (abs(z) < 0.05) {
      sinc = 1.0 - z2 / 6.0 + z2 * z2 / 120.0;
      moment = z * (1.0 / 3.0 - z2 / 30.0 + z2 * z2 / 840.0);
    } else {
      sinc = sin(z) / z;
      moment = (sin(z) - z * cos(z)) / z2;
    }
    float phase = omega * (x + middle - (channel + 0.5) * samplePitch / 3.0);
    sum += weight * 2.0 * sin(3.141592653589793 * float(harmonic) / 3.0)
      / (3.141592653589793 * float(harmonic))
      * vec2(cos(phase) * sinc, -halfWidth * sin(phase) * moment);
  }
  return 2.0 * halfWidth * sum;
}

float maskedSegment(float channel, float x, float first, float last, float value, float slope) {
  return dot(vec2(value, slope), maskMoments(channel, x, first, last));
}

${ERF}
float texel(int index, int row, int channel) {
  int inside = clamp(index, 0, textureSize(spread, 0).x - 1);
  float value = texelFetch(spread, ivec2(inside, row), 0)[channel];
  return inside == index ? value : 0.0;
}
// Spread light and its moment (light times mean squared spot scale).
vec2 lightMoments(int index, int row, int channel) {
  int inside = clamp(index, 0, textureSize(spread, 0).x - 1);
  float value = texelFetch(spread, ivec2(inside, row), 0)[channel];
  float square = texelFetch(widths, ivec2(inside, row), 0)[channel];
  return inside == index ? value * vec2(1.0, square) : vec2(0.0);
}

// Integral of the unit hat (linear interpolation basis) up to x.
float hatIntegral(float x) {
  x = clamp(x, -1.0, 1.0);
  return x <= 0.0 ? 0.5 * (x + 1.0) * (x + 1.0) : 1.0 - 0.5 * (1.0 - x) * (1.0 - x);
}

// Output pixel's horizontal box in sample units, texels from..to. Its
// grille-weighted interpolation integrals do not depend on the row. Up to
// four texels keep them in near; wider boxes evaluate them in the row loop.
struct Box {
  int from, to;
  float first, last, width, centre, channel, screenX;
  vec4 near;
};

float grilleHat(Box box, int index) {
  if (box.width < ${glslFloat(BOX_MINIMUM)})
    return maskedSegment(box.channel, box.screenX, -0.5, 0.5,
      max(0.0, 1.0 - abs(box.centre - float(index))), 0.0);
  float first = max(-0.5, (float(index) - 1.0 - box.centre) / box.width);
  float middle = (float(index) - box.centre) / box.width;
  float last = min(0.5, (float(index) + 1.0 - box.centre) / box.width);
  float leftEnd = min(last, middle), rightStart = max(first, middle);
  float a = 1.0 - abs(box.centre + box.width * 0.5 * (first + leftEnd) - float(index));
  float b = 1.0 - abs(box.centre + box.width * 0.5 * (rightStart + last) - float(index));
  return maskedSegment(box.channel, box.screenX, first, leftEnd, a, box.width)
    + maskedSegment(box.channel, box.screenX, rightStart, last, b, -box.width);
}

// Texels from..to touched by the box, without the costly grille moments.
Box boxSpan(float x) {
  Box box;
  box.centre = (x + margin) * oversample - 0.5;
  box.width = sampleFootprint.x * oversample;
  if (box.width < ${glslFloat(BOX_MINIMUM)}) {
    box.from = int(floor(box.centre));
    box.to = box.from + 1;
  } else {
    box.first = box.centre - 0.5 * box.width;
    box.last = box.centre + 0.5 * box.width;
    box.from = int(floor(box.first));
    box.to = int(ceil(box.last));
  }
  return box;
}

void fillBox(inout Box box, int channel, float screenX) {
  float centre = box.centre;
  box.channel = float(channel);
  box.screenX = screenX;
  box.near = vec4(0.0);
  if (box.width < ${glslFloat(BOX_MINIMUM)}) {
    float left = floor(centre);
    float mean = maskMoments(float(channel), screenX, -0.5, 0.5).x;
    box.near.xy = mean * vec2(1.0 - (centre - left), centre - left);
  } else if (box.to - box.from < 4) {
    // Adjacent hats share a linear interval. Evaluate its two mask moments
    // once and distribute them to both samples, keeping the exact integral.
    for (int i = 0; i < 3; i++) {
      float index = float(box.from + i);
      float first = max(-0.5, (index - centre) / box.width);
      float last = min(0.5, (index + 1.0 - centre) / box.width);
      if (last <= first) continue;
      vec2 moments = maskMoments(float(channel), screenX, first, last);
      float fraction = centre + box.width * 0.5 * (first + last) - index;
      box.near[i] += (1.0 - fraction) * moments.x - box.width * moments.y;
      box.near[i + 1] += fraction * moments.x + box.width * moments.y;
    }
  }
}

// Mean of interpolated spot light times the filtered grille over the box.
float along(Box box, int row, int channel) {
  if (box.to - box.from < 4) {
    return dot(box.near, vec4(
      texel(box.from, row, channel), texel(box.from + 1, row, channel),
      texel(box.from + 2, row, channel), texel(box.from + 3, row, channel)));
  }
  float sum = 0.0;
  int first = max(box.from, 0);
  int last = min(box.to, textureSize(spread, 0).x - 1);
  for (int index = first; index <= last; index++) {
    sum += texel(index, row, channel) * grilleHat(box, index);
  }
  return sum;
}

// along() of the light and of its moment, with the same weights.
vec2 alongMoments(Box box, int row, int channel) {
  if (box.to - box.from < 4) {
    return box.near.x * lightMoments(box.from, row, channel)
      + box.near.y * lightMoments(box.from + 1, row, channel)
      + box.near.z * lightMoments(box.from + 2, row, channel)
      + box.near.w * lightMoments(box.from + 3, row, channel);
  }
  vec2 sum = vec2(0.0);
  int first = max(box.from, 0);
  int last = min(box.to, textureSize(spread, 0).x - 1);
  for (int index = first; index <= last; index++) {
    sum += lightMoments(index, row, channel) * grilleHat(box, index);
  }
  return sum;
}

// Mean vertical beam density over the output pixel's height.
float lineWeight(float distance) {
  if (sampleFootprint.y < ${glslFloat(BOX_MINIMUM)})
    return exp(-distance * distance / (2.0 * rowSigma * rowSigma)) / (rowSigma * 2.5066282746310002);
  float scale = 0.7071067811865476 / rowSigma, halfHeight = 0.5 * sampleFootprint.y;
  return (erf((distance + halfHeight) * scale) - erf((distance - halfHeight) * scale))
    / (2.0 * sampleFootprint.y);
}

float density(float x, float s) {
  return exp(-0.5 * x * x / (s * s)) / (s * 2.5066282746310002);
}
float mass(float d, float s, float width) {
  float scale = 0.7071067811865476 / s;
  return 0.5 * (erf((d + 0.5 * width) * scale) - erf((d - 0.5 * width) * scale));
}
float wireShadow(float y) {
  return min(1.0, sampleWires[2] * (density(y - sampleWires[0] * sampleWires[3], antialias)
    + density(y - sampleWires[1] * sampleWires[3], antialias)));
}

// The normal thin-wire path integrates products of two Gaussians analytically.
// Saturated shadows retain their existing clamp via composite Gauss-Legendre.
float wiredLine(float distance, float y, float bound) {
  float bare = lineWeight(distance);
  // This upper bound makes far-away wires negligible before Gaussian products.
  if (!BEAM_WIRES || bound < ${glslFloat(WIRE_BOUND)}) return bare;
  vec2 offsets = vec2(y) - sampleWires.xy * sampleWires[3];
  if (bound > 1.0 || sampleFootprint.y < ${glslFloat(BOX_MINIMUM)}) {
    bool point = sampleFootprint.y < ${glslFloat(BOX_MINIMUM)};
    float scale = point ? 1.0 : sampleFootprint.y;
    float first = point ? -0.5 : max(-0.5 * sampleFootprint.y, -distance - 8.0 * rowSigma);
    float last = point ? 0.5 : min(0.5 * sampleFootprint.y, -distance + 8.0 * rowSigma);
    int count = max(1, int(ceil((last - first) / min(point ? 1.0 : rowSigma, scale / 32.0))));
    float halfWidth = (last - first) / (2.0 * float(count)), sum = 0.0;
    const float nodes[4] = float[4](0.1834346424956498, 0.525532409916329, 0.7966664774136267, 0.9602898564975363);
    const float weights[4] = float[4](0.362683783378362, 0.3137066458778873, 0.2223810344533745, 0.1012285362903763);
    for (int i = 0; i < count && last > first; i++) {
      float middle = first + float(2 * i + 1) * halfWidth;
      for (int n = 0; n < 4; n++) {
        float a = middle - halfWidth * nodes[n], b = middle + halfWidth * nodes[n];
        float left = (point ? bare : density(distance + a, rowSigma)) * (1.0 - wireShadow(y + a / scale));
        float right = (point ? bare : density(distance + b, rowSigma)) * (1.0 - wireShadow(y + b / scale));
        sum += halfWidth * weights[n] * (left + right);
      }
    }
    return sum / scale;
  }
  float wireSigma = sampleFootprint.y * antialias;
  float variance = rowSigma * rowSigma + wireSigma * wireSigma;
  float productSigma = rowSigma * wireSigma * inversesqrt(variance);
  float sum = bare;
  for (int wire = 0; wire < 2; wire++) {
    float offset = sampleFootprint.y * offsets[wire];
    float middle = (distance * wireSigma * wireSigma + offset * rowSigma * rowSigma) / variance;
    sum -= sampleWires[2] * density(distance - offset, sqrt(variance)) * mass(middle, productSigma, sampleFootprint.y);
  }
  return sum;
}

float beam(int channel, vec2 at, float screenX, float screenY, float wireBound) {
  float line = at.y * size.y, sum = 0.0;
  float reach = ${glslFloat(LINE_REACH)} * sigma * max(1.0, spotScaleMax) + 0.5 * sampleFootprint.y;
  int first = max(0, int(ceil(line - reach - 0.5)));
  int last = min(int(size.y) - 1, int(floor(line + reach - 0.5)));
  // Exact shortcuts outside the direct beam (the halo stays active): with no
  // row in reach, or a box whose texels all lie outside the spread texture
  // (texel() reads them as 0; along() reads up to from + 3), the sum stays 0.
  if (first > last) return 0.0;
  Box box = boxSpan(at.x * size.x);
  if (max(box.to, box.from + 3) < 0 || box.from >= textureSize(spread, 0).x) return 0.0;
  fillBox(box, channel, screenX);
  rowSigma = sigma;
  for (int row = first; row <= last; row++) {
    float value;
    if (!BEAM_GROWTH) {
      value = along(box, row, channel);
    } else {
      // The box's spread light carries the spots of the samples it came from:
      // their energy-weighted mean squared scale sets the vertical spot.
      vec2 light = alongMoments(box, row, channel);
      value = light.x;
      rowSigma = sigma * sqrt(meanSquare(vec3(light.x), vec3(light.y)).x);
    }
    // A row without light adds exactly nothing; skip its spot and wire terms.
    if (value == 0.0) continue;
    // Each row reaches LINE_REACH of its own spot (beam.mjs lineReaches).
    float distance = line - (float(row) + 0.5);
    if (abs(distance) > ${glslFloat(LINE_REACH)} * rowSigma + 0.5 * sampleFootprint.y
      + ${glslFloat(REACH_TOLERANCE)}) continue;
    sum += wiredLine(distance, screenY, wireBound) * value;
  }
  return sum;
}

// Weight of halo texel index in the output pixel's box first..last around
// texel: the hat's mean over the box, or its value for a point footprint.
float haloWeight(float texel, float first, float last, float footprint, float index) {
  return footprint < ${glslFloat(BOX_MINIMUM)} ? max(0.0, 1.0 - abs(texel - index))
    : (hatIntegral(last - index) - hatIntegral(first - index)) / footprint;
}

vec3 haloAt(vec2 at) {
  vec2 texel = at * size + haloMargin - 0.5;
  ivec2 size = textureSize(halo, 0);
  vec2 first = texel - 0.5 * sampleFootprint, last = texel + 0.5 * sampleFootprint;
  ivec2 from = max(ivec2(floor(first)), ivec2(0));
  ivec2 to = min(ivec2(ceil(last)), size - 1);
  vec3 sum = vec3(0.0);
  // A box under one texel touches at most three texels per axis. The fixed
  // 3 x 3 sum has no loop bounds and keeps the order of the general loop; a
  // texel beyond to has weight 0 and adds exactly nothing.
  if (all(lessThan(sampleFootprint, vec2(1.0))) && all(lessThanEqual(from + 2, size - 1))) {
    vec3 wx = vec3(
      haloWeight(texel.x, first.x, last.x, sampleFootprint.x, float(from.x)),
      haloWeight(texel.x, first.x, last.x, sampleFootprint.x, float(from.x + 1)),
      haloWeight(texel.x, first.x, last.x, sampleFootprint.x, float(from.x + 2)));
    for (int row = 0; row < 3; row++) {
      float wy = haloWeight(texel.y, first.y, last.y, sampleFootprint.y, float(from.y + row));
      for (int column = 0; column < 3; column++)
        sum += texelFetch(halo, from + ivec2(column, row), 0).rgb * wx[column] * wy;
    }
    return sum;
  }
  for (int row = from.y; row <= to.y; row++) {
    float wy = haloWeight(texel.y, first.y, last.y, sampleFootprint.y, float(row));
    for (int column = from.x; column <= to.x; column++) {
      float wx = haloWeight(texel.x, first.x, last.x, sampleFootprint.x, float(column));
      sum += texelFetch(halo, ivec2(column, row), 0).rgb * wx * wy;
    }
  }
  return sum;
}

${DITHER}
vec3 srgb(vec3 light) {
  light = clamp(light, 0.0, 1.0);
  return mix(1.055 * pow(light, vec3(1.0 / 2.4)) - 0.055, 12.92 * light,
             lessThanEqual(light, vec3(0.0031308)));
}

vec2 shift(vec4 x, vec4 y, vec2 uv) {
  vec4 terms = vec4(1.0, uv.x, uv.y, uv.x * uv.y);
  return vec2(dot(x, terms), dot(y, terms)) / screenMm;
}

void main() {
  vec2 screen = position;
  sampleFootprint = footprint;
  samplePitch = pitch;
  sampleWires = wires;
  float x = gl_FragCoord.x;
  if (BEAM_CURVED) {
    // The same stable front ray/cylinder intersection as geometry.mjs.
    float r = curvature.x, d = curvature.y, u = position.x - 0.5;
    float root = sqrt(d * d * r * r - u * u * d * (d + 2.0 * r));
    float t = d * (d + 2.0 * r) / (d * (d + r) + root);
    float derivative = t * t * u / root;
    vec2 scale = vec2(t + u * derivative, t);
    screen = 0.5 + (position - 0.5) * t;
    // Local rectangular footprint: scale follows perspective; the small
    // horizontal-to-vertical shear is omitted (documented model limit).
    sampleFootprint *= scale;
    samplePitch /= scale.x;
    x = screen.x * outputSize.x / scale.x;
    sampleWires.zw /= scale.y;
  }
  vec2 uv = screen * 2.0 - 1.0;
  vec2 green = (screen - picture.xy) / picture.zw;
  float y = screen.y * sampleWires[3];
  vec2 nearest = max(abs(vec2(y) - sampleWires.xy * sampleWires[3]) - 0.5, vec2(0.0));
  float wireBound = sampleWires[2] * (density(nearest.x, antialias) + density(nearest.y, antialias));
  vec3 direct = vec3(
    beam(0, (screen - shift(redX, redY, uv) - picture.xy) / picture.zw, x, y, wireBound),
    beam(1, green, x, y, wireBound),
    beam(2, (screen - shift(blueX, blueY, uv) - picture.xy) / picture.zw, x, y, wireBound)
  );
  // The glass redistributes the fraction haloEnergy of the emitted light: the
  // direct term keeps the rest, the unshifted halo (blurred light times the
  // mean grille transmission 1/3, without wires) carries it. The uniform branch
  // avoids four unused texture reads at zero energy.
  vec3 scattered = vec3(0.0);
  if (BEAM_HALO) scattered = haloEnergy * haloAt(green) / 3.0;
  vec3 light = gain * ((1.0 - haloEnergy) * direct + scattered);
  ivec2 pixel = ivec2(int(gl_FragCoord.x), int(outputSize.y) - 1 - int(gl_FragCoord.y));
  color = vec4(quantize(srgb(colour * light), pixel), 1.0);
}
`;

// BEAM for one renderer: its profile's fixed features become constants, so
// the compiler drops the unused paths and needs fewer registers
// (docs/CRT-FILTER.md, "Performance"). The uniforms keep their values; growth,
// halo and curved must match them. wires false is the variant for rows
// outside the damper wires' reach. The output is dithered.
export const beamShader = ({ growth, halo, curved, wires }) =>
  BEAM.replace(
    'precision highp float;\n',
    'precision highp float;\n' +
      `#define BEAM_GROWTH ${!!growth}\n#define BEAM_HALO ${!!halo}\n` +
      `#define BEAM_CURVED ${!!curved}\n#define BEAM_WIRES ${!!wires}\n` +
      '#define OUTPUT_DITHER true\n',
  );
