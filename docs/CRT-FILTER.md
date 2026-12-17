# CRT filter

The game picture as on a Sony PVM-20M2E, fed by a PAL Super Nintendo
SNSP-CPU-1CHIP-01 or -02 with C11 replaced by 470 nF, over a PAL RGB cable.
The filter models the signal path instead of painting a look: scanlines come
from the beam profile, colours from the phosphor, sharpness from the
bandwidth. This document is the single CRT reference: model, browser
integration with the monitor bezel, renderer, measurements, sources,
assumptions and tests. The SNES output stage that feeds the
monitor is described separately in [VIDEO-OUTPUT.md](VIDEO-OUTPUT.md), the
50/60 Hz switch in [VIDEO-STANDARD.md](VIDEO-STANDARD.md).

Code: [src/crt/](../src/crt/) ([crt.mjs](../src/crt/crt.mjs) renderer,
[geometry.mjs](../src/crt/geometry.mjs), [signal.mjs](../src/crt/signal.mjs),
[beam.mjs](../src/crt/beam.mjs) CPU reference, [area.mjs](../src/crt/area.mjs),
[screen.mjs](../src/crt/screen.mjs), [colour.mjs](../src/crt/colour.mjs),
[shaders.mjs](../src/crt/shaders.mjs), [profiles.mjs](../src/crt/profiles.mjs),
[controls.mjs](../src/crt/controls.mjs), [dither-tile.mjs](../src/crt/dither-tile.mjs)),
used by [start.mjs](../src/browser/start.mjs) and
[bezel.mjs](../src/browser/bezel.mjs).

## Principles

- The module `src/crt/` knows nothing about the game. It needs a **source
  profile** (picture size, pixel clock, position in the raster, pixel format,
  video standard; optional `rgbOutput` for the source voltage and output
  network) and a **monitor profile** (tube and electronics values with their
  sources). Here `SNES_PAL_RGB` (or `SNES_PAL_RGB_60`) and `SONY_PVM_20M2E`.
- Every stage finishes within the same picture: no additional input delay,
  frame history or queued frame (user rule).
- Real-device measurements are outside the project scope (user decision
  2026-11-02). The model uses published sources and labelled assumptions;
  source gaps are limits, not open measurement tasks.
- The CPU reference ([beam.mjs](../src/crt/beam.mjs)) and the GPU passes
  implement the same model. Their agreement proves implementation
  consistency, not calibration to hardware.
- Not tuned to the user's own display (user decision 2026-12-04): output is
  IEC 61966-2-1 sRGB or Display P3, no HDR, target a 60 Hz display.

## Interface

```js
const crt = createCrt(canvas, { source, monitor, enabled }); // createCrtAsync compiles in parallel
crt.draw(pixels); // RGBA, format per source profile; identical frames cost nothing
crt.setEnabled(false); // takes effect at once, redraws the last picture
crt.setControls({ brightness: 0.02, contrast: 1.2 }); // black-level bias and light gain
crt.setControls({ horizontalSize: 1, verticalSize: 1.2 }); // H.SIZE and V.SIZE deflection
crt.limits; // deflection-size bounds: MIN_DEFLECTION up to the full-screen fill
crt.setOverlay(uiPixels); // source-sized straight-alpha RGBA, null clears it
crt.controls; // copy of the current settings
crt.toSource(clientX, clientY); // screen point to source pixel (mouse)
crt.layout; // aspect ratio, picture position, surface, bounds and the factory reference
crt.snapshot(); // output bytes in device pixels (tests)
crt.source(); // retained raw input frame, without the optional UI overlay
```

The module sets the canvas aspect ratio itself and renders at full device
pixel size (ResizeObserver). The tube needs WebGL2 with float targets
(`EXT_color_buffer_float`); without them only the pixel picture exists
(`available` is false and the button disappears), without WebGL2 it uses 2D.
`draw()` compares the frame word-wise with a private copy of the previous
one; an unchanged frame runs no upload and no GPU pass, so still screens cost
no GPU time. `setOverlay` composites a source-resolution UI before the upload
(start screen, [START-SCREEN.md](START-SCREEN.md)); it shares all signal and
surface effects. Plain output (CRT off) is the exact square-pixel picture,
always tagged sRGB.

## In the game

- **CRT picture** in **Options → Graphics** and the key F9 (not bindable)
  toggle the tube; default on, stored as `shadowrun.crt.1`. The mouse maps
  through `toSource` in both modes.
- **CRT settings** in the same overlay: Brightness, Contrast, Horizontal size
  and Vertical size sliders and Restore defaults. They redraw the last picture
  at once, also while paused, and persist as `shadowrun.crt.controls.1`.
  Defaults: 0% brightness, 100% contrast, 100% horizontal and 110% vertical
  size (`CRT_DEFAULTS` in start.mjs; the renderer itself defaults to the
  factory raster, 100% and 100%). Disabled when the CRT is off, hidden when it
  is unavailable; slider keys do not reach the game.
- **Fullscreen** in the page menu. With the bezel the complete front fits the
  display, without it the canvas fills the height. Esc is the game's back
  key: with the Keyboard Lock API (Edge, Chrome) a short Esc goes to the game
  and a held Esc ends fullscreen.
- **Monitor bezel**: see [Monitor bezel](#monitor-bezel).

## Signal and light

**Levels.** The PPU stores the 5-bit step after its brightness register
(2100) per channel as `v<<3|v>>2`; the DAC sees `value>>3`, normalized as
code / 31. The PPU's brightness model stays authoritative; no separate
analogue brightness formula is applied. The DAC is linear (no located source
for a non-linear ramp; see [VIDEO-OUTPUT.md](VIDEO-OUTPUT.md)).

**Source output.** The stock PAL 1CHIP network (nominal DAC/S-RGB/buffer
gain 1.1840 relative to 0.7 Vpp, 39 ohm series, 47 pF shunt, an assumed 2 m
coax cable of 133.4 pF and the PAL loads) gives a causal RC of 3.449 ns.
User premise: the 470 nF C11 ghosting modification is installed; residual
ghosting is negligible. Sources and limits: [VIDEO-OUTPUT.md](VIDEO-OUTPUT.md).

**Bandwidth.** A Gaussian low-pass with -3 dB at 10 MHz along the line,
computed in time (sigma about 13 ns, 10 to 90% rise about 34 ns, roughly a
fifth of a pixel). Each DAC level is held over its source pixel; the combined
source RC and monitor response is integrated over that interval. Outside the
picture the signal is 0 (blanking). Support is
`max(3, ceil(6 * sigma + 20 * tau))` source pixels each side (omitted mass
below 2e-9); truncation and blanking are never renormalized. Interval weights
and picture coverage depend only on the sample column, so they are computed
once in double precision (`lightResponse`) into a small RGBA32F table.

**Monitor controls.** `L = contrast * max(V + brightness, 0)^gamma` in the
LIGHT pass, after the low-pass and before spot, grille and halation, with the
gain and black-level roles of BT.1886 Annex 1 and the measured PVM gamma 2.25.
Brightness is gated by the filtered picture window, so the blanked border
does not light up; beam spread and halo still reach it. Light above
reference white stays in the float passes; only output encoding clips.

| Slider     | Range          | Model parameter                                 | Default |
| ---------- | -------------- | ----------------------------------------------- | ------- |
| Brightness | -100% to +100% | bias -0.1 to +0.1 of normalized video amplitude | 0%      |
| Contrast   | 0% to 200%     | relative emitted-light gain 0 to 2              | 100%    |

These ranges are model choices; Sony gives no knob law. Aperture correction
has no effect on RGB per the operating instructions and is not modelled.

## Deflection: H.SIZE and V.SIZE

User request 2026-12-02: reduce the black borders of the PAL picture with
convergence and curvature behaving as on a real PVM. H.SIZE and V.SIZE are
service adjustments of the deflection circuit (Sony manual, sections 5 and 6,
PDF/printed page 29: `NOR 50 V.SIZE`, `NOR H.SIZE`, monoscope Tables 5-3 and
5-4), not front-panel controls; the manual gives no range.

- The sizes multiply the deflection about the screen centre. Cylinder,
  grille, damper wires and convergence field stay fixed on the tube, so a
  larger picture reaches the stronger corner misconvergence and curvature.
  Pincushion, bow, linearity and centring stay ideal.
- Spot and halo sigmas are fixed in mm; in source units they shrink by
  1/size, so scanline gaps open with a larger V.SIZE. Electronics stay in time.
- Beam energy is conserved: the gain divides by both sizes, so the mean
  picture dims by `1 / (H.SIZE * V.SIZE)` while an isolated line keeps its peak.
- Controls are in units of the 50 Hz factory picture, so the 50/60 Hz switch
  keeps slider travel and limits.
- Range: `MIN_DEFLECTION` 0.9 up to the full-screen fill (PAL SNES on the
  20M2E: H.SIZE 113.8%, V.SIZE 135.3%). With the bezel the sliders end where
  the picture reaches its opening; without it the picture takes the largest
  sizes and the sliders are fixed (the stored choice returns with the bezel).
- Targets and kernel margins are sized for `MIN_RASTER_DEFLECTION` 0.75, so a
  control change updates only uniforms and the layout.
- Square source pixels need H.SIZE = V.SIZE / 1.388; 100% keeps the PAL pixel
  aspect of about 1.39.

## Geometry and curved surface

The usable 4:3 screen shows the PAL raster with the PVM's 5% underscan
(interpreted as a raster 5% smaller in each direction, centred). The picture
uses a 52 µs analogue window and 288 active lines; one source row per raster
line; the 224-line picture is centred (no sync-relative first line is known).
A source pixel is about 1.388 times as wide as high; the picture fills 92.5%
of the active line and 77.8% of the lines. Coordinates start at the top left;
source pixel coordinates refer to edges, and the inverse mapping leaves
border points outside the source instead of clamping them.

The tube face is a convex cylinder (user-approved 2026-11-02): 1100 mm
horizontal radius over the 384 mm chord (edge depth about 16.9 mm), flat
vertically, viewed frontally from 600 mm. Perspective scales centred
coordinates by `D / (D + Z)`; no brightness multiplier is applied (surface
radiance is reprojected). BEAM intersects every output ray with the cylinder
before sampling light, convergence, grille, wires and halo; local inverse-map
derivatives scale the footprint, grille pitch and wire width. The area
integral uses a local rectangular footprint: shear and changing derivatives
inside one output pixel are omitted (shear below 0.055 output pixels on the
current profile). `layout.picture` stays the unprojected raster; curved
layouts add `surface` and the projected `bounds` (including top/bottom
extrema between the corners). Profiles without `curvature` keep the planar
path. Glass refraction, faceplate thickness and reflections are outside the
model.

## Beam

**Spot.** 600 TV lines are 300 periods per picture height, 7.69 MHz along the
line, where the electronics leave 0.815. At an assumed 5% residual system
contrast the Gaussian spot has sigma 0.361 line spacings (0.260 source
pixels horizontally). Order as in the tube: voltage after the low-pass, gun
characteristic, then the spot spreads the light. In a reference-white area
the light between two lines falls to about 74% of the line centre, which is
the output reference white.

**Spot growth with beam current** (labelled hypothesis, user decision
2026-12-04). Colour CRT gun patents ([US6525459B1](https://patents.google.com/patent/US6525459))
and gun literature confirm only that the spot grows with current. The form
follows the Langmuir limit (D. B. Langmuir, "Theoretical limitations of
cathode-ray tubes", Proc. IRE 25(8), 1937): space-charge spot area grows with
current, added in quadrature to a fixed part:

```
sigma(L)^2 = sigma0^2 * (1 + perLight * L)
sigma(L)   = sigma_spec * sqrt((1 + perLight * L) / (1 + perLight * referenceLight))
```

L is the controlled light of that gun relative to reference white. The
600-TV-line spot holds at `referenceLight` 1; `perLight` 1 is assumed (the
low-current spot is 1/sqrt(2) of the specified one). L is clamped to
`maxLight` (3.51 for the stock profile), which sets all reaches (`maxScale`
1.50) and the four-pixel LIGHT margin.

| Light L                           | Spot sigma (lines) | Gap between lines in a flat field |
| --------------------------------- | ------------------ | --------------------------------- |
| 0.05                              | 0.262              | 32% of the line centre            |
| 0.3                               | 0.291              | 46%                               |
| 1 (reference white)               | 0.361              | 74%                               |
| 1.46 (stock 1CHIP white, 0.829 V) | 0.400              | 84%                               |

- **Horizontally** each light sample (eight per source pixel) spreads with
  the normal density of its own spot (`grownSpotWeight`), over five sigmas of
  the largest spot (all but 6e-7 of its light, midpoint sum equal to the
  integral within 1e-14).
- **Vertically** each row's spot follows the spots its light came from
  (2026-12-16). SPOT also sums the moment `M = sum(e * s^2)` of each sample's
  spread light `e` and squared scale `s^2` and writes `M / E` per channel to a
  second RGBA16F target (`meanSpotSquare`, clamped to the squared scales of
  light 0 and maxLight). BEAM weights `E` and `E * M / E` alike and uses
  `sigma * sqrt(M / E)`: one Gaussian with the variance of the mixture. Against
  the exact per-sample mixture the largest error is at most 4 codes (white
  point 1, steps 1 to 3, lettering 3); the earlier rule that took the width
  from the spread light reached 27 codes at sharp edges. Flat fields are exact
  by construction. Study: `.cache/crt-spot-width-study.mjs` (local).
- Each row reaches four sigmas of its own spot (`LINE_REACH`, with a 1e-6-line
  tolerance); the vertical line weight keeps unit mass for every sigma.
- A profile without `spotGrowth` keeps the fixed spot exactly and allocates
  no width target.

## Screen

**Aperture grille.** 0.4 mm pitch over 384 mm visible width (960 triads); R,
G and B each a third of the pitch, without black separating stripes
(assumption). Area-true: a white area averages a third of the line centre
(user 2026-10-30: no compensation in the filter). At 4K about 3 output pixels
per triad, at 1080p 1.5. The mask is a Fourier series of up to 16 harmonics
with a Gaussian response of sigma 0.8 output pixels (`ANTIALIAS`) and a 1e-4
cutoff; at Nyquist about 4.25% of a harmonic remains. This suppresses
aliasing; the finite series guarantees neither zero moiré nor positive light
at arbitrary scales (at pitch 1.5 pixels the mask ranges 0.331 to 0.335; ringing
becomes visible only at pitches no target screen reaches).

**Damper wires.** Two, at 27.3% and 72.7% of the screen height (from the Sony
GDM-20E21 instructions; Sony's support article confirms two wires on large
Trinitrons), 0.05 mm wide (assumed), as a thin Gaussian shadow (sigma 0.8
output pixels); at 4K about a fifth darker, visible only on bright areas. The
shadow hits the direct light only. The GPU has two wire slots.

**Convergence.** Red and blue relative to green each a field
`c0 + cu*u + cv*v + cuv*u*v` in mm: about 0.2 mm red-blue distance at the
centre, up to about 0.85 mm in the corners, corners different (a well-adjusted
set after the user's proposal, below Sony's typical 0.6/1.0 mm). It is
evaluated at the output pixel centre and translates the pixel's box; the
grille and wires stay fixed.

**Colour.** Measured P-22 primaries of a PVM-20M2U (Raney: red 0.630/0.345,
green 0.285/0.605, blue 0.150/0.065, gamma 2.25), balanced to D65 (Sony's
factory setting, user choice), output in sRGB or Display P3 (`output:
'auto'`; P3 uses P3 primaries with D65 and the sRGB transfer). The P-22 red
lies just outside sRGB. Matrices preserve XYZ without chromatic adaptation.

## Glass halo

The faceplate reflects part of the emitted light back (internal reflection
at the glass/air surface); the phosphor scatters it again beside its origin.
That light is missing from the direct picture, so the glass redistributes it
(user decision 2026-12-16; before, the halo was added on top):

```
output = gain * ((1 - energy) * direct + energy * halo / 3)
```

with an assumed Gaussian sigma of 10 mm and energy 0.05. The halo starts from
the pre-spot light averaged per source pixel, is blurred by two separable
passes on small targets, sampled unshifted with bilinear hat weights over the
output pixel and multiplied by the mean grille transmission 1/3, without
wire shadows. It reaches into the black border. Against an exact 10 mm blur of
the direct light this path differs by at most one code and carries 99.8 to
100.1% of the energy; the canvas crops at most 0.02%. Redistribution scales
the total light to 0.952 of the former additive model (flat fields about
2.5 codes darker). Study: `.cache/crt-halo-study.mjs` (local).

## Output-area integration and encoding

Each output pixel averages `beam * filteredGrille * wireTransmission` over its
area, plus the separately averaged halo; gain, colour matrix, clipping and
transfer follow the integral.

- **Horizontal:** the linear interpolant of the spot samples times the
  Fourier grille is integrated exactly with closed-form cosine moments
  (stable polynomials below 0.05 radians). Up to four texels (all footprints
  below two samples, covering 1080p and 4K) use a fixed path that shares
  interval moments; wider boxes loop over every overlapping sample.
- **Vertical:** each row's Gaussian line is integrated exactly over the
  pixel's height with the Abramowitz/Stegun 7.1.26 erf (error below 1.5e-7,
  same in JS and GLSL). An unsaturated wire shadow times the line is another
  Gaussian; where both shadows can exceed one, composite eight-point
  Gauss-Legendre quadrature keeps the clamp. Wires with a per-pixel shadow
  bound below 1e-8 are skipped.
- **Limits:** footprints below `BOX_MINIMUM` (1e-3 lines or samples) use
  point sampling. Traversal follows the actual footprint and textures, down
  to a 1 by 1 canvas; summed light stays within 1e-4 from 512 x 384 down to
  3 x 2 outputs.
- **Exact shortcuts** (2026-12-16): a row whose box light is exactly 0 skips
  its spot and wire terms; a channel with no row in reach or a box entirely
  outside the spread texture returns 0 before the grille moments. No
  threshold is involved.

**Transfer and dither.** sRGB transfer (also for Display P3), then a static
8-bit dither: `floor(255 * value + offset) / 255`, so each encoded value
rounds up with probability equal to its fraction; black stays 0 and white 255. The offsets come from a 64 x 64 blue-noise tile repeated over the output
(rows from the top), one threshold shared by all three channels so neutral
greys get no coloured speckles (2026-12-16; before, a white-noise hash per
channel). The tile is this repository's own void-and-cluster result
(Ulichney, "The void-and-cluster method for dither array generation", Proc.
SPIE 1913, 1993; Gaussian energy filter sigma 1.5 pixels, fixed seed),
generated by [crt-dither-tile.mjs](../tools/crt-dither-tile.mjs) into
[dither-tile.mjs](../src/crt/dither-tile.mjs). Offsets `(2r + 1) / 8192` are
exact in float32, so `outputByte` in signal.mjs and the GLSL `DITHER` block
(an R32F texture) agree byte for byte.

| Pattern (flat fields, codes 1.3 to 127.5) | Low-passed RMS error, luminance | Chroma      |
| ----------------------------------------- | ------------------------------- | ----------- |
| White-noise hash, separate channels (old) | 0.061–0.071                     | 0.131–0.150 |
| Blue noise, separate thresholds           | 0.011–0.012                     | 0.024–0.026 |
| Blue noise, shared threshold (current)    | 0.015–0.016                     | 0           |

The error is in codes after an eye-like Gaussian low-pass of 1.5 output
pixels. Rounding by linear light between neighbouring codes was evaluated and
not adopted: the encoded rule's mean-light bias is at most 0.08% (code 10).

## Renderer

Passes ([shaders.mjs](../src/crt/shaders.mjs)), all within one draw:

| Pass      | Target                    | Work                                                                                                |
| --------- | ------------------------- | --------------------------------------------------------------------------------------------------- |
| LIGHT     | RGBA16F, 2112 x 224       | Held levels through the response table, controls and gun curve; eight samples per source pixel.     |
| SPOT      | RGBA16F x 2, 2112 x 224   | Horizontal spot per sample; with spot growth also `M / E` into the second target.                   |
| HALO_BASE | RGBA16F, 318 x 310        | Mean light per source pixel, with its own zero margin.                                              |
| HALO_BLUR | RGBA16F, 318 x 310, twice | Separable Gaussian, full-support normalization, zero outside.                                       |
| BEAM      | canvas                    | Curved projection, convergence, output-area integral, halo mix, colour matrix, transfer and dither. |

- **BEAM variants** ([shaders.mjs](../src/crt/shaders.mjs) `beamShader`): the
  renderer compiles BEAM with the profile's fixed features as constants (spot
  growth, halation, curved surface, output dither), so the compiler drops the
  unused paths. Two variants differ only in the damper wires: the rows within
  a wire's reach (`wireBands` in [crt.mjs](../src/crt/crt.mjs)) take the
  variant with wires, all other rows the one without, each under a scissor
  box. Outside the bands every pixel's wire bound stays below `WIRE_BOUND`
  (1e-8), where the wired shader also returns the bare line, so both give the
  same bytes; [crt-renderer.test.mjs](../tools/crt-renderer.test.mjs) repeats
  the bound for every pixel of five canvas sizes. The generic `BEAM` export
  keeps every feature as a uniform choice for the shader tests.
  | PLAIN | canvas | Nearest source texel inside the picture, black outside (CRT off). |

- **Limits**, checked before any GPU allocation: source level bits 1 to 8,
  oversampling at most 16, LIGHT and spot reach at most 64 texels (spot at the
  largest current), halo reach at most 128, at most two damper wires; other
  profiles are rejected. Without halation no halo targets or passes exist.
- **Colour space:** only enabled tube output uses
  `drawingBufferColorSpace = 'display-p3'`, where the browser supports it;
  switching the CRT retags before redrawing.
- **Uniforms** take their scalar type from the linked program
  (`getActiveUniform`), so a sampler can never be set as a float.
- **Ownership:** `destroy()` deletes every texture, framebuffer and program
  once and is idempotent; drawing afterwards throws.
- **Memory:** 14,033,376 bytes of textures: RGBA8 source 229,376, RGBA32F
  response table 67,584, three 2112 x 224 RGBA16F targets 3,784,704 each,
  three halo targets 788,640 each and the 16,384-byte dither tile. Output and
  compositor buffers come on top (one RGBA8 buffer is 6.2 MB at 1080p, 24.9 MB
  at 4K).

## Performance

`npm run benchmark:crt -- 80` ([crt-benchmark.mjs](../tools/crt-benchmark.mjs))
runs headless Edge with hardware acceleration on an empty page
([isolated-page.mjs](../tools/isolated-page.mjs)), two seconds of warm-up and
80 changed draws per case, and records browser, renderer, texture allocation,
submission time and GPU time (`EXT_disjoint_timer_query_webgl2`, disjoint
results discarded). It measures the isolated renderer, not game FPS or
latency. 2026-12-17, Edge 159, RTX 4070 through ANGLE/D3D11:

| Canvas      | CRT off, GPU median | CRT on, GPU median / p95 | Before 2026-12-17 |
| ----------- | ------------------- | ------------------------ | ----------------- |
| 1440 x 1080 | 0.024 ms            | 0.50 / 0.52 ms           | 0.62 ms           |
| 2880 x 2160 | 0.052 ms            | 1.45 / 1.51 ms           | 1.85 ms           |

Run-to-run spread is about ±0.05 ms at 4K. BEAM takes most of the GPU time;
the passes before it cost about 0.2 ms whatever the canvas size. Identical
frames cost no GPU work.

**Shader optimisation 2026-12-17** (4K, GPU median; all 28 byte comparisons
below unchanged). Kept: BEAM variants with fixed profile features (1.85 to
1.69 ms), the halo read as a fixed 3 x 3 sum when the footprint is under one
halo texel (to 1.57 ms), the variant without wires outside the wire bands (to
1.45 ms), and texel reads with a clamped index instead of a branch (within
the noise, kept as branch-free). Removal experiments on the original BEAM
located the cost: the grille moments about 0.45 ms, the wire terms about
0.25 ms (registers more than arithmetic, since few rows use them), the halo
read about 0.2 ms, the erf pairs of the vertical spot about 0.2 ms. Rejected,
because slower on this compiler: sine and cosine recurrences over the grille
harmonics with multiplied weights (1.99 instead of 1.85 ms, and 1.79 instead
of 1.67 ms on the specialised shader; at 4K the pitch is about
three output pixels, so only harmonics 1 and 2 pass the cutoff and the
unrolled original loop is cheap) and reading only the nonzero near texels
behind branches (1.80 instead of 1.69 ms: the branches serialize the texture reads).
A 4:3 picture is 1440 x 1080 on a 1080p screen and 2880 x 2160 at 4K (about 7
output pixels per raster line); with the bezel the canvas is smaller.

**Byte comparisons.** `npm run snapshots:crt -- render <dir>`
([crt-snapshots.mjs](../tools/crt-snapshots.mjs)) renders 28 fixed cases:
game pictures at NMIs 2500, 4800 and 7900 of the live-benchmark route and a
ramp pattern, at 1080p and 4K with factory, preset (V.SIZE 110%) and largest
sizes, the 60 Hz source and two small windows. `compare <a> <b>` lists every
differing channel. Render baseline and candidate into separate directories
and each twice: repeated renders are byte-identical. Shader restructuring can
move single channels by one code through changed code generation (seen in
the damper-wire rows on 2026-12-16), which a candidate must explain.

## Monitor bezel

User decisions 2026-11-02 and 2026-11-05: an optional Sony PVM-20M2E front as
a surround, now a pixel-style version of the supplied photograph, with its
own switch **Monitor bezel** in **Options → Graphics**, default on, stored as
`shadowrun.crt.bezel.1`. It shows only while the CRT is available and on; F9
or **CRT picture** hide it without losing its preference. If the PNG cannot
load, the normal canvas layout remains.

- **Fit** (user 2026-11-30): the complete front fits the browser viewport,
  preserving its aspect, also in fullscreen; without the bezel the canvas fits
  by its own aspect. The Options button stays at the upper right.
- **Image:** [pvm-20m2e-bezel.png](../src/browser/pvm-20m2e-bezel.png), 1254 by
  1254 RGBA with binary alpha, 11,645 bytes (decoded about 6 MiB), a static
  decorative layer above the canvas that ignores pointer events. The browser
  shows only the front view, source rectangle `FRONT` (48,152) 1162 by 920,
  scaled uniformly; the glass opening is `GLASS` (142,261) 972 by 706
  ([bezel.mjs](../src/browser/bezel.mjs)).
- **Picture placement:** the projected bounds of the factory raster
  (`layout.reference`, sizes 100%) fit into 98% of the opening. The reference
  ignores H.SIZE and V.SIZE (user 2026-12-02), so the surround keeps its zoom
  like a real cabinet while the sizes move the picture edges. Vertically the
  picture centres on the visible hole at y 604.5 (user 2026-12-03), which
  balances the top and bottom margins at the corners; the curved lower lip
  leaves the centre column about 17 artwork pixels lower. `bezel.limits` gives
  the sizes at which the picture reaches the opening (corner rows 262 to 947);
  the size sliders end there.
- Canvas padding hidden under the cabinet receives no pointer input; mouse
  coordinates use the canvas's fractional CSS bounds and the inverse
  cylinder projection. With the bezel the picture has fewer output pixels
  than without; nothing compensates for this.
- **Provenance:** AI-derived decorative artwork (built-in image generation,
  alpha-only edits of the supplied PVM-20M2E photograph: background and
  screen cut out, lid, control deck and inner glass strips cleared), then
  replaced by the user's pixel-style version of the same front; the source
  copy is [Ressources/pvm-20m2e-bezel.png](../Ressources/pvm-20m2e-bezel.png),
  SHA-256 `D152503101EDB8707AF2CF4AB198BB7D846843FBE1E80933F95B1EA6856E8946`
  for both copies, provenance chunk removed at the user's request. It is not
  evidence for the monitor's physical geometry. The edit prompts and the
  earlier photographic overlay remain in the Git history.

## Sources

Hardware documents are cited with PDF and printed page; the Sony manual's
local PDF has no text layer, values were read from page images.

- **Sony PVM-20M2E:** Operation and Maintenance Manual
  PVM-14M2U/14M2E/20M2U/20M2E/14M4U/14M4E/20M4U/20M4E
  ([PDF](../Ressources/SONY-PVM-20M2U-20M4U-Operation-Maintenance-Manual.pdf),
  [public mirror](https://www.crt-mon.com/pdf/SONY/SONY-PVM-20M2U-20M4U-Operation-Maintenance-Manual.pdf)),
  Specifications PDF/printed 2 to 4: 600 TV lines; RGB 10 MHz ±3 dB, 0.7 Vpp
  at 75 ohms; aperture correction 0 to +6 dB; Normal 7% overscan, Under 5%
  underscan; convergence centre 0.6 mm, edge 1.0 mm (typical); D65/D93,
  factory D65; 20M2E P-22 phosphor (20M4E EBU, 20M4U SMPTE-C). Spare parts
  PDF 92, printed 110: picture tube 20FZ5 (DARK), 8-736-135-05, for 20M2U/E;
  yoke Y20FZA. Section 5, PDF/printed 29 to 30: deflection adjustments and a
  20-inch underscan target of 364 by 272 mm (Table 5-6).
- **Sony data sheet PVM-M series**
  ([PDF](../Ressources/Sony_PVM_14M2U_Datasheet_2016218115534.pdf), local PDF 3):
  PVM-20M2U AG pitch 0.4 mm, P-22, 48.0 cm visible diagonal, 600 TV lines.
  The 384 mm width follows from 4:3.
- **Sony Operating Instructions 3-859-663-25(1)**
  ([PDF](https://pro.sony/s3/cms-static-content/operation-manual/3859663251.pdf)),
  PDF/printed 6 and 7: CONTRAST and BRIGHT work on RGB; PHASE, CHROMA and
  APERTURE do not. PDF/printed 16 to 18: family specifications.
- **Sony family evidence:** the M2MD service manual
  ([PDF](https://consolemods.org/wiki/images/c/c3/PVM-20M2MD_PVM-14M2MD_Service_Manual.pdf),
  section 7-4, item 172) lists the same 20FZ5 part for 20M2MDU/E/A. M4 models
  use 20MT1/20MT3 (800 TV-line class) and 14-inch models other sizes; their
  spot, pitch, wire or colour values are not transferred.
  [CTV-25R1 training manual](https://device.report/m/4f5b6d38ab36f009736f3d44f50c70e54f0b3715d3b210f010c26dda4908505f.pdf#page=11),
  PDF 11, printed 7: the Trinitron face is cylindrical (shape only; the user
  estimated 1000 to 1200 mm radius). Sony
  [support article S500081251](https://www.sony.co.kr/electronics/support/articles/S500081251):
  two damper wires on 17-inch and larger monitors, without positions.
- **Phosphor:** Keith Raney's PVM-20M2U row in Dan Mons's
  [colour_matrix_adaptations data](https://raw.githubusercontent.com/danmons/colour_matrix_adaptations/main/csv/inputs.csv)
  (`Raney_PVM_20M2U`, also in ChthonVII/gamutthingy as `P22_trinitron_raney1`);
  his [account](https://retrorgb.com/colour-malarkey.html) names serviced
  units profiled with a colourimeter. Raw sweeps, meter, uncertainty and a
  measured white are absent; the row's D93 white is nominal.
- **Video timing:** [ITU-R BT.470-6](https://www.itu.int/dms_pubrec/itu-r/rec/bt/R-REC-BT.470-6-199811-S!!PDF-E.pdf),
  Annex 1, Table 2, PDF/printed 5: 64 µs line minus about 12 µs blanking gives
  the 52 µs reference window. [ITU-R BT.601-7](https://www.itu.int/dms_pubrec/itu-r/rec/bt/R-REC-BT.601-7-201103-I!!PDF-E.pdf),
  Annex 1, Part A, Table 4, PDF 10, printed 8: 720 digital samples per line
  (53 1/3 µs), a digital window that does not locate the analogue picture.
  Nintendo [Book I](../Ressources/book1_text.pdf), chapter 2, SETINI (2133),
  PDF 133, printed 2-27-18: bit 2 selects 224 or 239 lines. fullsnes (SNES
  Timing Oscillators, H/V Counters, PPU Timers) gives the PAL master clock
  21.2813700 MHz and the visible lines and dots, but no sync-relative first
  line; searches for PAL RGB captures with raw timing found none.
- **Control equation:** [ITU-R BT.1886](https://www.itu.int/rec/R-REC-BT.1886-0-201103-I/en),
  Annex 1, PDF 4, printed 2: `L = a * max(V + b, 0)^gamma` for the roles of
  contrast and brightness, not as a PVM measurement.
- **Output spaces:** IEC 61966-2-1 sRGB; Display P3 per
  [CSS Color 4](https://www.w3.org/TR/2026/CRD-css-color-4-20261029/),
  sections 10.2 and 10.4; section 19's matrices are the independent test
  reference.
- **Beam and optics literature:** Knudson et al., Information Display 5(5),
  1968 ([DOI](https://doi.org/10.1002/j.2637-496X.1968.tb05066.x)), and
  Banbury and Whitfield, Displays 2(4), 1981
  ([DOI](<https://doi.org/10.1016/0141-9382(81)90158-X>)): Gaussian
  approximations and their operating-condition limits; Infante, Journal of the
  SID 1(2), 1993 ([DOI](https://doi.org/10.1889/1.1984864)): current-dependent
  non-Gaussian tails; [AAPM TG18](https://www.aapm.org/pubs/reports/OR_03.pdf),
  section 4.7, PDF 114 to 118, printed 105 to 109: veiling glare as optical and
  electron scattering. None calibrates a PVM-20M2E.
- **Persistence:** P-22 blue and green fall to 10% well under 100 µs, red in a
  few hundred µs up to about 0.85 ms (sources disagree); invisible against
  20 ms per picture on a sample-and-hold display, so not modelled (user
  decision 2026-12-04: no beam-scan or black-frame simulation).
- **Superseded:** crtdatabase.com named the Trinitron M49KGH11X for the
  PVM-20M2U; Sony's parts list naming 20FZ5 replaces it for this profile.

## Assumptions and source limits

| Parameter                    | Status                                                                                                  |
| ---------------------------- | ------------------------------------------------------------------------------------------------------- |
| PAL window and picture place | 52 µs, 288 lines and a centred picture are model geometry, not measured SNES blanking or first line.    |
| PAL master clock             | 21.28137 MHz (X1 17.734476 MHz times 6/5); the Nintendo manual does not establish the PAL figure.       |
| Electronics response         | Gaussian with exactly -3 dB at 10 MHz; Sony gives no transfer curve.                                    |
| Spot and resolution          | Gaussian spot and 5% limiting contrast are model choices; the 600-line measuring condition is unknown.  |
| Spot growth                  | Linear-variance form and `perLight` 1 are a hypothesis.                                                 |
| Phosphor and gamma           | Raney's 20M2U values transferred to the 20M2E; measuring conditions absent.                             |
| Underscan                    | One 5% parameter on both axes, centred.                                                                 |
| Grille                       | Equal thirds without black stripes.                                                                     |
| Damper wires                 | Positions borrowed from the GDM-20E21, width 0.05 mm assumed.                                           |
| Halo                         | Sigma 10 mm and 5% redistributed energy assumed; real halation depends on faceplate thickness and tint. |
| Convergence                  | An assumed smooth field; Sony's figures are typical, not a measured map.                                |
| Curvature and viewing        | 1100 mm cylinder and 600 mm frontal distance assumed.                                                   |
| Monitor controls             | Relative ranges; no knob law, blanking pedestal or retrace modelled.                                    |
| Source output                | Nominal stock gain, ideal buffer and clamp, assumed cable; see [VIDEO-OUTPUT.md](VIDEO-OUTPUT.md).      |

**Numerical approximations retained after review** (current profile only;
a profile change needs a renewed review, `node tools/crt-convergence-review.mjs`
and `node tools/crt-curved-area-review.mjs`):

- Convergence as a translation at the pixel centre: against displacement
  varying throughout the pixel, below 0.006 fractional codes at 1080p and
  0.002 at 4K (below 0.18 at tiny outputs). Measured before the electrical
  source stage; not a global bound.
- Curved surface with a local rectangular footprint: against an independent
  spatial reference with grille, wires and halo, at most 0.08 codes at 1080p
  and 0.05 at 4K (0.84 at 64 x 48); with the picture filling the whole screen
  0.11 and 0.06. Projection variation dominates.
- Grille ringing of the finite Fourier series stays within 5e-5 of exact
  stripe integration for pitches 0.5 to 12 pixels.

## Tests

Node: `crt-geometry` (raster, aspect, underscan, cylinder projection, inverse,
bounds, rejection), `crt-controls` (defaults, bounds, stored values),
`crt-colour` (W3C matrices, orientation, XYZ white), `crt-screen` (stripe and
wire quadrature, convergence), `crt-area` (stripe convolution times spot
hats, beam/wire products, saturation, point limit), `crt-signal` and
`crt-signal-boundaries` (DAC steps, -3 dB point, rise time, response table,
held-level quadrature, controls, clipping only at encoding), `crt-video-output`
(source network), `crt-beam` (forward MTF, kernel weights, output-area
integrals, energy conservation down to 3 x 2, spot growth, `meanSpotSquare`,
halo redistribution and light balance), `crt-convergence` and
`crt-dither-tile` (module equals generator output, permutation, exact black
and white, low-passed error bound).

Real Edge: `crt-shaders` (each pass in isolated RGBA32F probes against
independent quadrature or discrete sums, including SPOT's second output, BEAM
at a sharp edge of two spot widths and the dither bytes over more than one
tile), `crt-renderer` (unchanged frames skip the GPU, Display P3 tagging,
reduced and broad profiles and tiny canvases against the reference, GPU
objects counted and freed, no WebGL error), `crt-browser` (plain output is
the exact enlarged pattern; tube output within two codes of the reference;
`toSource`; F9 and stored state; monitor controls and sliders),
`crt-curved-area` (independent curved integration against the reference and
a real product render within one code), `bezel-browser` (preferences, CRT
gating, missing image, transparent aperture, active-picture coverage, mouse
mapping, fitting in wide, narrow and short windows, fullscreen) and
`start-screen-browser`. `live-game-browser` compares the picture passed to
the module with the native picture.

## Decision history

- 2026-10-30: CRT on by default; D65; 4K development target with 1080p as the
  lower limit; area-true brightness without compensation; halo, wires and
  convergence as labelled approximations.
- 2026-11-01/02: source research and per-module reviews; output-pixel area
  integration of beam, grille and wires (higher GPU cost accepted); support
  derived from sigma instead of fixed loop caps; nominal PAL 1CHIP source
  stage; curved cylinder; measurements declared out of scope.
- 2026-11-02 and 11-05: monitor bezel, then its pixel-style front.
- 2026-11-30 to 12-03: the bezel fits the viewport; H.SIZE and V.SIZE with a
  110% V.SIZE preset; surround fixed to the factory raster; vertical centring.
- 2026-12-04: spot growth with beam current as a hypothesis; precomputed
  LIGHT table; unchanged frames skip the GPU; no persistence simulation.
- 2026-12-16: exact BEAM shortcuts (4K about 2.05 to 1.83 ms); vertical spot
  from the moment of the spread light; blue-noise dither; glass halo as
  redistribution.
