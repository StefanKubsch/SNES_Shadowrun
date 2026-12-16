# CRT performance and image quality plan

Proposal based on the 2026-12-16 experiments. The shader variants ran in an
isolated browser. The production implementation is described in
[CRT-FILTER.md](CRT-FILTER.md).

Start with the two shortcuts in the final beam pass. Measure the cost of the
more accurate spot model against that faster baseline. Then evaluate glass
scattering and output dithering independently. Reserve partial redraws for a
separate experiment because they change how the renderer retains a picture.

Progress: steps 1 and 2 shipped on 2026-12-16; results are in
[CRT-FILTER.md](CRT-FILTER.md#exact-beam-shortcuts-2026-12-16) and
[the spot width section](CRT-FILTER.md#spot-width-at-sharp-edges-2026-12-16).
Step 3 shipped as redistribution after the user's decision ([CRT-FILTER.md](CRT-FILTER.md#glass-halo-as-redistribution-2026-12-16)). Step 4
shipped the blue-noise pattern and kept the rounding rule
([Output dither](CRT-FILTER.md#output-dither)).
Byte comparisons of later steps use `npm run snapshots:crt` (render, compare).

## What the picture must preserve

The target is the [PAL 1CHIP RGB signal](VIDEO-OUTPUT.md) with the 470 nF C11
modification feeding the Sony PVM-20M2E. Keep the CRT module independent of the
game. Use the existing [profiles](../src/crt/profiles.mjs) and distinguish
manufacturer data, transferred measurements and [model assumptions](CRT-RESEARCH.md).
The comparisons below can establish numerical accuracy within that model.
Spot growth and the glass parameters remain hypotheses for this tube.

Preserve full device resolution, integration over the output pixel, physical
grille pitch, area-based brightness, D65 and the existing colour spaces.
Keep the same-frame response to input, resize, overlays and controls. A still
picture must stay still and permit the renderer to skip all GPU work. Plain
output must remain byte-exact. Follow the [output-area decision](STRATEGY.md)
and the [bezel geometry](CRT-BEZEL.md).

## Measurements that set the priorities

Edge 159.0.4402.55, ANGLE/D3D11, RTX 4070, driver 32.0.16.2147, PAL, sRGB.
The [standard benchmark](../tools/crt-benchmark.mjs) ran on an isolated page,
with two seconds of warm-up and 80 changed draws per case. The GPU timer was
available with no disjoint results. Times are milliseconds per changed draw.

| Canvas      | Plain GPU median | CRT GPU median | CRT GPU p95 | CRT submission median |
| ----------- | ---------------: | -------------: | ----------: | --------------------: |
| 1440 × 1080 |            0.024 |          0.654 |       0.669 |                 0.045 |
| 2880 × 2160 |            0.052 |          2.052 |       2.386 |                 0.050 |

Separate GPU queries around each draw call gave the following medians over
60 draws. The last column uses the sum of those medians as its denominator.

| Canvas      | LIGHT |  SPOT | Three halo passes combined |  BEAM | BEAM share |
| ----------- | ----: | ----: | -------------------------: | ----: | ---------: |
| 1440 × 1080 | 0.023 | 0.084 |                      0.030 | 0.509 |        79% |
| 2880 × 2160 | 0.024 | 0.085 |                      0.030 | 1.876 |        93% |

Allocated textures totalled 9.76 MiB, excluding output and compositor buffers.
Repeated identical frames caused zero uploads and zero draws. Prioritize
BEAM and preserve the inexpensive small halo targets.

### Reproduce the comparison

1. Run `npm run benchmark:crt -- 80` on the same hardware before and after each
   candidate. Record revision, browser, renderer, driver, control values,
   actual canvas dimensions, GPU median and p95, submission time and allocated
   bytes. Exclude disjoint queries. Keep synchronous readback out of product
   timing. The standard command covers the first table. The other experiments
   used temporary probes. Recreate those probes in the benchmark tools as
   needed for acceptance.
2. Use the seed and inputs from [live-benchmark.mjs](../tools/live-benchmark.mjs)
   for 9,000 NMIs. Capture source RGBA at NMIs 2500, 4800 and 7900. Time 60
   changed draws per image after warm-up, toggling the red byte at (128, 112)
   with XOR 248 to force a draw. Restore the original image for comparisons.
   Bracket each candidate with control runs, warm each identically and compare
   repeated full snapshots. Record differing channel counts, locations and
   maximum error. Keep game inputs and timing instrumentation in tools.
3. Repeat with the actual [browser preset](../src/browser/start.mjs). The
   isolated measurements used factory H.SIZE and V.SIZE of 100% and a full
   4:3 canvas. The game defaults to 110% V.SIZE with the bezel enabled.
   Check both bezel settings at 1080p and 4K. Also exercise the 50/60 Hz
   switch, control limits, small windows, curved corners and both wire
   positions. Record the canvas size after layout settles.
4. For system load, pace changed frames at 50 Hz without synchronous readback.
   Include idle, repeated identical frames, plain output and CRT. Compare
   original, candidate, candidate, original on the same image. Warm each for
   12 seconds, then sample board power, clock and utilization once a second
   for eight seconds. Record browser CPU time, actual submissions, uploads
   and missed slots. Check whole-game pacing separately with audio active.

## 1. Avoid work with zero direct light

Done (2026-12-16): both shortcuts shipped together as exact skips.

In [the beam shader](../src/crt/shaders.mjs), evaluate two changes separately
and together. Keep the current CPU reference and compare against it.

- **Zero row contribution.** After `along()`, skip the vertical integral,
  spot growth and wire calculation when the channel contribution equals
  exactly zero. A threshold would discard faint light.
- **Outside the direct beam.** Before building the horizontal box, prove that
  its support misses the spread texture or that no source row is in reach.
  Use the channel's displaced coordinates, curved pixel footprint, interpolation
  support, actual margins, maximum spot reach and boundary tolerances. Keep
  the halo calculation active outside the picture.

On the three game images, the zero check alone took 1.82–1.87 ms at 4K with
byte-identical output. The border check alone took 1.74–1.75 ms. The combined
results below use the mean of the two control medians for each image.

| Canvas      | Control medians, approximately | Combined medians | Time saved per image |
| ----------- | -----------------------------: | ---------------: | -------------------: |
| 1440 × 1080 |                        0.65 ms |   0.545–0.562 ms |           13.5–15.9% |
| 2880 × 2160 |                   1.99–2.00 ms |   1.605–1.650 ms |           16.9–19.5% |

The 4K power comparison used the image at NMI 7900 with one byte toggled.
Board power medians were 24.62 and 25.66 W for the controls, 23.34 and
24.07 W for the combined variant. All four runs met the submission cadence.
The short runs suggest a modest saving on this card. Browser CPU times varied
too much to establish a CPU saving. These measurements describe the isolated
renderer and whole graphics card under the observed background load.

**Acceptance.** The controlled repeat matched every 1080p byte. At 4K,
three channels differed by one code. Check NMI 4800 at (578, 1566) blue
and (1360, 1571) red, and NMI 7900 at (1777, 591) green. Coordinates start
at the top left. Compare direct light, halo and pre-dither values with
[tubeReference](../src/crt/beam.mjs) and inspect rounding thresholds.
Establish whether the early exit discarded any contributing sample. Keep
only shortcuts with explained differences, correct support at all tested
boundaries and repeatable savings. The zero check can ship independently.

## 2. Preserve spot width at sharp edges

Done (2026-12-16): SPOT stores `M / E` rather than `M`, which keeps RGBA16F
precise for dim light; BEAM multiplies it back with the spread light.

The current vertical pass infers width from horizontally spread brightness.
A dim edge can be the tail of a bright, wide spot. Adapt the idea of carrying
width information from [crt-beans](https://github.com/aduffey/crt-beans/blob/main/slang-shaders/shaders/scanline_horizontal.inc)
to our Gaussian model and existing current-dependent growth curve.

1. Build an independent, high-precision 2D reference for small patches. Spread
   each source light sample with its own horizontal and vertical widths before
   summing contributions over the output pixel. Increase integration density
   until the reference error is smaller than the difference under study.
2. In [beam.mjs](../src/crt/beam.mjs), accumulate energy `E = sum(e)` and
   second moment `M = sum(e * sigmaY²)` per source row and colour channel.
   Here `e` includes the horizontal spot weight. Apply the same box and grille
   weights to both sums before taking `sqrt(M / E)`. Handle zero energy,
   near-black precision and numerical excursions at the limits explicitly.
   One effective Gaussian approximates a mixture even when its variance agrees.
3. If the CPU result improves, prototype a second RGBA16F attachment in the
   existing SPOT pass and read it in BEAM. Budget another 3.61 MiB at
   2112 × 224 plus read bandwidth. Measure both passes, verify framebuffer
   support and release resources on source switches and destruction.

**Acceptance.** Compare vertical profiles, worst local error and integrated
light against the 2D reference for a white point, a brightness step, adjacent
different intensities, a thin red line and dialogue lettering. Require lower
edge error with stable flat fields, reference white and fixed-spot behaviour.
Report the extra time and memory against the accepted step 1 baseline.

## 3. Redistribute light in the glass

Measured on 2026-12-16; shipped as redistribution the same day (user decision).
The study (`.cache/crt-halo-study.mjs`, local) rendered direct light `D`
with the CPU reference at 512 x 384 on a flat screen, blurred it with the
exact 10 mm Gaussian (13.3 output pixels) and compared that with the small
halo path. Output codes are 8-bit sRGB without dither.

| Picture                 | Halo path error, relative / codes | Redistribution vs additive, codes max / mean |
| ----------------------- | --------------------------------- | -------------------------------------------- |
| White point             | 0.9% / 0                          | 4 / 0                                        |
| Flat white              | 1.6% / max 1, mean 0.03           | 4 / 2.5                                      |
| Red edge                | 1.0% / max 1, mean 0.01           | 5 / 0.5                                      |
| Game, NMI 2500 and 4800 | 0.9–1.0% / max 1, mean < 0.01     | 4 / 0.3–0.5                                  |

The halo path carries 99.8–100.1% of the blurred energy; the canvas crops at
most 0.02% of it. Its low-resolution input therefore needs no improvement.
Redistribution with the original gain scales the total light by 1 / 1.05
(0.952) for every picture; the white point's core loses 5%. The study does
not cover the curved surface.

Use the [crt-beans mixing idea](https://github.com/aduffey/crt-beans/blob/main/slang-shaders/shaders/composite_output.slang)
to test a physical interpretation of our existing assumptions. Today the
renderer adds a halo to the full direct term. For the trial, let `D` be the
linear light emitted after the beam, grille and wire shadows. Compare against
`0.95 * D + 0.05 * blur(D)` with a normalized Gaussian of 10 mm sigma.
This changes the meaning of the 5% parameter to a redistributed fraction.
Document the change and check existing profiles and valid parameter ranges.

The small halo path currently starts from earlier light samples and assumes
average grille transmission. Quantify its error against the reference before
changing the final mix. Improve the low-resolution input if necessary. Measure
before colour conversion, clipping and dithering. Include the halo in the
black surround and account for light cropped at the physical screen edge.

**Acceptance.** Check a point, a flat white field averaged over many lines
and triads, a coloured edge, a wire and a picture boundary. Account for energy
lost from the point core in its halo. Bound residual error from sampling,
finite support and cropping. Verify zero scattering and size controls. Report
the brightness change with the original gain and the cost of the chosen path.

## 4. Evaluate static output dithering

Done (2026-12-16): 4.1 showed no benefit (mean-light bias at most 0.08%) and
was not made; 4.2 shipped a void-and-cluster tile with a shared RGB threshold.

Separate the rounding rule from the pattern in [signal.mjs](../src/crt/signal.mjs)
and its [GLSL counterpart](../src/crt/shaders.mjs). Compare each change with
the preceding accepted result. See the [crt-beans output shader](https://github.com/aduffey/crt-beans/blob/main/slang-shaders/shaders/composite_output.slang).

1. Keep the fixed hash. Decode the two neighbouring output codes to linear
   light. Use the target's fractional position between them as the probability
   of choosing the upper code. Measure mean decoded light on dark ramps.
2. Hold that rule fixed and compare with a deterministic blue-noise tile in
   device coordinates. Record its origin and licence or reproducible generation
   method. Compare shared RGB thresholds with separate thresholds for neutral
   grey, near-neutral colours and saturated ramps. Check spatial clumping,
   visible repetition, coloured speckles, halo gradients and scanline edges.

**Acceptance.** Verify exact black and white, JS/GPU output bytes on controlled
inputs, sRGB and Display P3, repeated snapshots and zero redraws on still
frames. Keep each change only if its own comparison shows a benefit.

## Separate experiment — partial redraws

On the 9,000-NMI route, compare successive delivered source images bytewise,
including idle pictures. Count the smallest rectangle enclosing changed pixels
only when the renderer would redraw. During directional input, 3,183 of 3,349
changed images fit in at most 10% of the source area, with a median of 0.67%.
During dialogue, 340 of 342 met the 10% criterion. The affected output area
also includes the filter footprint.

Prototype a retained output target in [crt.mjs](../src/crt/crt.mjs). Updating
BEAM alone is the first experiment. Recompute the cheap earlier passes and
bound the changed output conservatively through the voltage filter, spot,
halo, interpolation, convergence and curved projection. Include both old and
new overlay extents. A retained 2880 × 2160 RGBA8 target costs 23.73 MiB
plus the cost of presenting it. Use full redraws on invalidation, resize,
source, profile or control changes and when the affected area is large.

**Acceptance.** Compare every output frame with full rendering over dialogue,
movement, scrolling, fades, menus and overlay removal. Check for stale pixels,
input delay and extra work on identical frames. Measure rectangle detection,
presentation, GPU time, p95, memory and power over the whole sequence. Adopt
only if the net gain justifies the retained buffer and complexity.

## Verification and delivery

Extend the relevant independent [beam](../tools/crt-beam.test.mjs),
[shader](../tools/crt-shaders.test.mjs), [renderer](../tools/crt-renderer.test.mjs)
and [browser](../tools/crt-browser.test.mjs) checks for each accepted change.
Record the model, remaining error and repeatable measurements in
[CRT-FILTER.md](CRT-FILTER.md). Follow the [project workflow](WORKFLOW.md)
for block checks, ESLint, commits and the shared release. The experiments
above are decision points. A discarded variant needs no product option.
