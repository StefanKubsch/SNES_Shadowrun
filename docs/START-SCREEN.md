# Monitor startup screen

User direction, 2026-11-02: centre the project identity, Start Game button and
loading/start status inside the virtual monitor, already processed by the CRT
filter. Use the supplied Shadowrun logo with a small "Enhanced" subtitle.
This is browser interface artwork, not a claim about the original SNES title.

## Presentation

[start-screen.mjs](../src/browser/start-screen.mjs) draws an event-driven
256 by 224 RGBA interface. The supplied logo, subtitle, Start Game rectangle
and wrapped status text form a centred block within the active game picture.
The logo is contained proportionally, with compensation for the PAL model's
nonsquare pixels while CRT is enabled. Plain output redraws it for square
pixels. The monitor's existing bezel crop, underscan, cylindrical projection,
scanlines, grille, wires, colour and brightness/contrast all apply to this UI.
The first real game frame removes the startup block. Later pause messages and
refused debug room requests appear in a small bottom-centred filtered panel;
a successful debug room request clears that panel. The return-exit hint stays
in the menu button's tooltip, so it cannot cover gameplay after leaving the
room. Errors restore the startup screen and its usable start button. A missing
logo falls back to text.

User direction, 2026-11-29: show the supplied PAL SNES wireframe animation
before this screen. The progress track has been removed. User refinement, 2026-11-30: the wireframe bezel is removed. The console
and cartridge fade in together over the first 400 ms on a uniform dark
background, while insertion and camera motion begin. The
small [boot.mjs](../src/browser/boot.mjs) entry loads the independent
[loading-animation.mjs](../src/browser/loading-animation.mjs) renderer and
starts the game module graph after the browser has had a paint opportunity.
Data and the selected language load alongside the animation. Its motion spans
6.2 seconds, excluding any wait for content readiness.
The animation stays at browser resolution without the CRT filter. A trial
through the 256 by 224 game raster was rejected by the user because the
scanlines and reduced resolution obscured the wireframe detail. The existing
start screen keeps its normal CRT rendering.
User refinement, 2026-11-29: the console must stay switched off until all game
content and the selected language are ready. The cartridge insertion reaches
the existing power-switch boundary at 4.35 seconds and holds there if needed,
with a dark power LED. No animation frames are scheduled during this wait.
The start module signals readiness after both data and language resolve; an
early signal is retained even if the renderer has not initialized yet.
Only then can the power slider and red LED finish switching on. The label
flashes in the same red as the power LED, rising over 80 ms near the end of
the switch movement and fading over 1.12 seconds. The label texture is tinted
red, with the same color equation in WebGL and software. A bright inner ribbon
and broader soft halo surround the label; the
LED uses stronger inner glow and a broad halo too. These are depth-tested
mesh edges, so occlusion and rotation remain intact. The console stays green.
The pulse ends before the final pose and the subsequent console fade.
Once ready, the console first fades out over 650 ms against the dark loading background. Only after that fade ends,
a one-second eased dissolve reveals the pixel bezel and filtered logo/button underneath. Input
stays inert until the transition completes. The loading animation uses 75 percent of the browser viewport width and height,
centred independently of the saved monitor
zoom. Its camera frames the complete console and cartridge within that area
and adapts to window resizing. A browser regression checks the first layout
with the boot module blocked and with both saved zoom settings.
The power LED lights up bright red on switch-on, with a depth-tested red glow
that fades in with the existing power motion.

Reduced-motion preferences show the inserted cartridge with power off, then
switch directly to the powered final pose when data is ready. They skip the
label flash, initial fade-in and both exit fades. A loader graphics failure does
not block readiness; a game data failure removes the loader immediately and
shows the existing error screen. Module loading errors also reveal a readable
HTML status. The animation releases its resize observer and WebGL context.

The monitor and game picture fit the browser viewport automatically; the
loading animation keeps its separate centred 75 percent viewport area.

The animation originated in the user-supplied
`shadowrun_snes_green_wireframe_v6.html` prototype. The standalone HTML file
has been removed; the production loader lives in
[loading-animation.mjs](../src/browser/loading-animation.mjs), retaining the
depth-tested WebGL renderer and software fallback. The cartridge label,
PAL console mesh and lettering are refined below. Preview click/restart/seek
controls are omitted. It renders within 75 percent of the browser viewport. This is browser artwork, not SNES output or new hardware evidence.
The server and static build already include browser modules, so no resource
folder or additional serving permission is needed.

Performance review, 2026-12-01: WebGL now uploads the model once per geometry
build into static buffers in model coordinates. The vertex shaders repeat
`placeVertex` and the framing of `updateView`: per-group case-height scale and
offsets, camera turn, perspective and framing. Edge vertices carry both
endpoints, so ribbons widen in screen space after projection. LED and label
flash colours come from uniform slots. A frame now sets uniforms and issues 13
draws without uploading vertex data. Before, it uploaded about 1.35 MB for 5,232
triangles, 3,928 ribbons and 11 decals. Measured in headless Edge at
1920 by 1080, median JavaScript time per frame fell from 0.74 ms to 0.05 ms
and the maximum from 3.4 ms to 0.15 ms. Reduced-motion stills before and after
differ by at most 2 of 255 per channel. The software fallback keeps its CPU
projection. The cartridge label is a separate 56 KB WebP
(`loading-label.webp`) that `index.html` preloads. It was previously 75 KB of
base64 inside the module, which shrank from 126 KB to 56 KB. Motion starts once
the label has loaded, after 1.5 s at most, so it cannot appear mid-turn.

User direction, 2026-12-01: a "LOADING GAME DATA" caption sits in a strip
below the console ([loading-caption.mjs](../src/browser/loading-caption.mjs)).
It uses a small stroke font drawn with the wireframe's halo, body and core
passes and colours (`WIREFRAME_COLORS`). It appears only while game data is
loading. `boot.mjs` does not create it once data is ready, and
`loadingScreen.ready()` starts its exit. Characters reveal with an intro
glitch, and idle bursts tear horizontal bands, add a faint ghost and briefly
swap glyphs. Three dots cycle. The exit glitches and collapses to a line.
Under reduced motion the caption is static and vanishes at once. The loader
browser test checks that it is visible while loading is held and hidden after
readiness.

The original H1, button and live status remain semantic HTML, visually clipped
to avoid duplicate unfiltered content. Keyboard focus is shown on the raster
button. Its native Enter/Space activation is preserved, and pointer activation
uses the same exact inverse CRT projection as game input. A background click
or drag into the button does not activate it. Startup clicks never set the
game's mouse buttons. The menu and cross-origin-isolation warning remain
ordinary browser UI outside the tube.

User direction, 2026-12-01: the burger menu, all overlays and the raster Start
Game button share one palette taken from the loading animation's wireframe
console (phosphor green lines on green-black surfaces). `index.html` defines it
as `--ui-*` custom properties; `overlays.css` and `start-screen.mjs` read them.
Hovered controls light up with a soft green glow. Overlay paragraphs use the
same text colour as tables and cards; only search results and binding
explanations stay muted. Error and occupied-slot red remains unchanged.

User direction, 2026-12-01: the phosphor-green "Enhanced" subtitle sits flush
in the logo's bottom-right corner; it stays centred below the text title when
the logo is missing. Ready data shows no status text, because the enabled
Start Game button is enough. The button therefore moves down (y 164 to 188 of
224), and startup messages begin at y 198.

Loading and rendering measurements, request scheduling and asynchronous CRT
preparation are documented in [STARTUP-PERFORMANCE.md](STARTUP-PERFORMANCE.md).

## PAL console model refinement

User reference, 2026-11-29: the supplied photograph of a PAL console, showing
its top controls, ON/OFF markings and front branding. Placement is matched
in model coordinates; this is an artwork interpretation of one perspective
photograph, not a calibrated 3D scan or a hardware geometry measurement.
The overall 200 by 242 shell footprint is retained.

- The dark panel changes from 174 by 174 to 166 by 178 model units, with
  rounder corners. Power and Reset centres move from plus/minus 59 to 55,
  bringing the gaps around the central Eject key closer to the photograph.
- Power becomes a long 25 by 26 sliding face with a raised rear thumb ridge,
  replacing the short 24 by 14 ribbed block. Its POWER legend belongs to the
  same motion group. The original eight-unit travel aligns the ridge with
  the fixed ON/OFF legends and hollow indicator circles to its left.
- EJECT moves toward the front edge of its key (depth 45 to 52); RESET also
  moves toward its front. The smaller POWER caption above the LED is added.
- The EJECT key rests down without a cartridge. Once the cartridge reaches the
  slot deck, the key and its legend rise smoothly through 4.4 model units with
  the remaining insertion travel. The surrounding recess stays fixed. The same
  motion is used for GPU/software rendering and the sampled camera framing.
- Nintendo uses the capsule wordmark contours; Super Nintendo uses the
  condensed italic letterforms and Entertainment System strip. Both are
  cached canvas decals, drawn from embedded vector paths by
  [console-branding.mjs](../src/browser/console-branding.mjs), without a font
  approximation or an extra runtime image download. Each GPU texture is
  reused if the cartridge label triggers the mesh's second construction.

Vector provenance (downloaded 2026-11-29; only color and fitting change):

- [Nintendo red logo](https://commons.wikimedia.org/wiki/File:Nintendo_red_logo.svg),
  Nintendo artwork extracted from its Elite Beat Agents manual, page 1;
  local original [nintendo-wordmark.svg](../Ressources/nintendo-wordmark.svg).
  The white inner capsule becomes transparent; letter counters keep their
  source winding. The original red is replaced with wireframe green.
- [Super Nintendo Entertainment System logo](https://commons.wikimedia.org/wiki/File:Super_Nintendo_Entertainment_System_logo.svg),
  vector recreation by Apollolux, 2017; local original
  [snes-wordmark.svg](../Ressources/snes-wordmark.svg). Its duplicate overlapping
  path group is omitted from the embedded drawing; all visible contours,
  including the lower strip, are retained in green.

Both Commons source pages identify the files as text-logo artwork; the marks
remain Nintendo's. The console photograph controls placement, rather than
any claim that the external vectors establish the PAL case dimensions.
Browser inspection covers the moving view and an additional raised camera
view used only for geometry review. Readiness, red LED/label pulse, software
occlusion, timing and the two-step fade keep their existing contracts.

The following cartridge and whole-loader neon-green refinement, including
the source photograph, generated label and final image prompt, is recorded
in [CARTRIDGE-ARTWORK.md](CARTRIDGE-ARTWORK.md).

### Camera and outer proportions

User review, 2026-11-29: the rear appeared too wide. The mesh's rounded shell
sections have the same width at front and rear; they do not flare towards the
back. Near-overhead photographs, including
[this PAL console photograph](https://i.ebayimg.com/00/s/MTYwMFgxMjg5/z/bKEAAOSwFQpoLBsV/%24_57.JPG?set_id=880000500F),
show approximately parallel sides. These photographs support the shape
interpretation, not a calibrated taper measurement.

The original orthographic projection gave distant parts no perspective
reduction. The loader now uses a finite camera distance of 800 model units.
The original turn is retained, with an anchored zoom from 0.84 through 1.2. A fixed framing
fits the actual combined motion of every mesh vertex across 64 time intervals,
instead of recentering and refitting the moving cartridge on every frame.
The zoom uses a fixed anchor near the case centre. The shorter canvas side
keeps a margin of 2.5 percent (at least 12 CSS pixels, capped at one quarter
on very small screens), including space for line glow and sampling deviation.
This uses more of the screen while keeping the entire motion inside it.
Framing is recalculated only when the canvas is resized.
Front edges appear larger than equal
distant edges. WebGL carries clip W for faces, lines and decals. The software
renderer uses the same projection and reciprocal-W texture interpolation,
so label and wordmark placement remain coherent across both paths. This
camera distance is an artwork choice, not a recovered photographic lens setting.

The dimension review also checked Nintendo's
[official PAL specifications](https://www.nintendo.com/nl-nl/Hardware/Nintendo-s-geschiedenis/Super-Nintendo/Technische-gegevens/Technische-gegevens-627042.html):
200 mm width, 72 mm height and 242 mm depth. The existing shell footprint is
already nominally 200 by 242. Its vertical envelope was too shallow: base 1
to the highest control at 62.2, or 61.2 model units. The case and its controls
now map that range to 0 through 72. The cartridge retains its own dimensions;
its entire insertion path moves up by the slot-deck height difference, keeping
the original 16.5-unit insertion depth against that reference plane.

This corrects the outer size ratio and camera projection. Individual moldings,
small protrusions, corner curves and rear details remain photo-based artwork,
not a complete measured CAD replica. Tests cover near/far convergence, clip
depth, symmetry, official height and preserved cartridge insertion depth.

Cartridge dimension review, 2026-12-01: the user measured a PAL cartridge at
127 mm wide and 88 mm high. It is 20 mm thick in the middle and about 17 mm at
the screws. Only the front face thins, linearly from the centre line to the
screw lines; the back is flat. The photo-derived model was 127 by 92 by 19.5
with parallel faces. The photograph's height-to-width ratio of 0.724 produced
the 92, against a measured 0.693. Published figures are close but unsourced or
unverified.
[Wikipedia](https://en.wikipedia.org/wiki/Super_Nintendo_Entertainment_System_Game_Pak)
lists PAL/JP at about 130 by 86 by 20 mm. A RetroPie forum measurement reports
127.75 by 87 mm and a 105.25 by 37.5 mm label. Its page blocks automated
reading, so these figures come from a search summary. The modelled label
(106.8 by 37.7, ratio 2.83) already matches that sticker ratio (2.81).
`cartridgeY` therefore keeps the label zone's size and moves it down; the
lower face below it absorbs the 4 mm. `cartridgeFront` puts the front 10 mm
in front of the seam at the centre line and 7 mm at x = ±57 and beyond; the
back stays 10 mm behind. The front cap breaks at the centre ridge and both
screw lines. Every edge ring carries the same ridge points on the top and
bottom edges, so the bright front edge lines follow the raised centre. Without
those points they ran straight behind it. Label recess, grip panels and lines
bend along the face. The grooved grip recess follows the user's measurements.
It is 72 by 6 mm, with its top 11 mm below the label's lower edge. It is 3 mm
deep in the outer thirds and 5 mm in the middle third. Its five ribs are left
out at the user's request because they looked restless at this scale. The
photo layout was a flat 76.5 by 9.2 panel with six ribs. It is now a real
opening in the front cap. Walls run down to floors that follow the face taper,
step walls stand at ±12 mm, and face-level fills close the gaps between the
box-shaped opening and the rounded ends. The label artwork is drawn as two decal halves with split texture coordinates.
The insertion path and depth are unchanged because the bottom edge stays
fixed. `loading-projection.test.mjs` checks the height mapping and the taper.

## In-game start menu

The game menu opened after the title has four entries: New Game, Saved Game,
Options, and Credits (German: Mitwirkende). Credits uses the original menu
font, arrow, highlight and input navigation; it is absent from the browser
burger menu. Up and Down wrap across all four rows. Selecting Credits plays
the existing ending sequence with the ending room's music. B or Start ends
it and returns to the start menu. Options and the saved-game submenu keep
their existing rows and behaviour.

The live game enables this port addition explicitly. Source equation checks
without that setting continue to compare the original three-row menu. The
cold-start pixel comparison also disables the extra row explicitly; the
separate live credits checks exercise the default four-row menu in both
languages.
Recorded pad inputs reproduce the new selection; the legacy credits event
remains readable for older recordings.

## Signal composition and retained source

[createCrt](../src/crt/crt.mjs) accepts `setOverlay(pixels)` for straight-alpha
RGBA at source resolution, or `setOverlay(null)` to clear it. Encoded channel
values blend over the opaque source before the normal input upload, DAC model
and CRT passes. For alpha byte `a`, each channel is rounded as
`floor((overlay*a + source*(255-a) + 127)/255)`. The alpha channel of the
display signal is opaque. Overlays follow the existing input quantization;
they do not get a separate high-resolution output or an extra GPU pass.

`source()` still returns the submitted raw frame, without UI or mutation.
Snapshots show the final displayed composition. New game frames are combined
with the current overlay when one is active. Invalid overlay lengths fail
before changing it. WebGL and 2D fallback use the same composition; clearing
the overlay restores the original plain pixels exactly.

The UI raster and overlay are updated only when state, logo, focus or hover
changes. Ordinary gameplay uploads the original frame directly, with no UI
copy or extra frame queue. A source-sized composite buffer (229,376 bytes) is
allocated lazily and reused; active live status panels require a copy/blend
when the underlying game frame changes. The offscreen Canvas2D raster and
its readback are also source-sized. Browser image caches are implementation
dependent. No input or simulation timing is changed.

## Logo provenance

- User source: [ShadowrunLogo.png](../Ressources/ShadowrunLogo.png).
  Unchanged PNG, 1500 by 729, 1,682,260 bytes, SHA-256
  `BB15215918BE7552D3437C7F71D4D2D0FB45140D3A28CCC09BF5430BFA9C3B8C`.
- Runtime copy: [shadowrun-logo.png](../src/browser/shadowrun-logo.png),
  reduced on 2026-11-20 at the user's request: 432 by 210, 40,744 bytes,
  SHA-256 `E4C2F8071B84D823305654A7D0172A960A8493C60EA20606C9DA5CFB8160F5F5`.

The start screen draws the logo at most 216 by 106 raster pixels
(`LOGO_MAX_WIDTH`, `LOGO_MAX_HEIGHT` in
[start-screen.mjs](../src/browser/start-screen.mjs)), so the runtime copy is
twice that width; the canvas still downsamples it with high-quality smoothing.
It was made from the source with Pillow 12.3: RGBA Lanczos resize to 432 by 210
(premultiplied alpha, no edge fringe), then a 256-entry RGBA palette (fast
octree, no dithering) saved as optimized PNG. At the drawn size it is visually
equal to the lossless reduction (163,498 bytes). Should the logo ever be drawn
larger, rebuild the runtime copy from the source at twice the new size.

The browser server exposes only the named runtime image, not the Ressources
directory. The source artwork remains lossless and untouched. No image
generation was used for this logo.

## Verification

[start-screen-browser.test.mjs](../tools/start-screen-browser.test.mjs) checks
loading progress with deliberately held downloads, the rasterized track and
its label, successful readiness and a failed download without false completion;
all four UI regions, semantic content, full CRT/reference agreement, exact
curved pointer activation, background rejection, plain output, keyboard start,
error recovery and the transition to the first game frame. A refused debug
room request followed by a successful request clears the overlay and restores
the underlying picture, including subsequent frames. Source bytes, the cleared
overlay, image dimensions, alpha and plain-output pixels are checked exactly.
For the filtered flat-colour fixture only, each RGB channel may differ by at
most one code between redraws. Independent alpha
cases exercise WebGL and 2D, fresh frames under a retained overlay, invalid
length rejection, source immutability and exact clearing. The existing live
browser comparison still consumes the unchanged native frame, including while
paused. Screenshot: `monitor-start-screen.png` in the focused browser log folder.

### GPU comparison diagnosis, 2026-11-07

The former bit-for-bit filtered redraw assertion failed in two release groups.
An isolated five-page GPU probe reproduced the same 2,199 differing RGB
channels twice, with a maximum difference of one code, unchanged source bytes,
no WebGL errors, and an exactly cleared overlay. Float readback located the
large difference in SPOT: identical LIGHT samples could produce adjacent
RGBA16F results, for example green 0.03631591796875 versus 0.036285400390625.
The browser/driver mechanism behind that arithmetic variation is not proved.

Disabling dithering, selecting a high-precision SPOT sampler and declaring its
output invariant did not remove the discrepancy. Diagnostic shader variants
with precomputed Gaussian weights or accumulation around the centre value
reduced the output differences but still left up to 24 one-code differences.
They are not product changes. The existing filtered pipeline retains its
equations, targets and performance. GLSL precision and invariance have distinct
contracts ([GLSL ES 3.00, sections 4.5 and 4.6](https://registry.khronos.org/OpenGL/specs/es/3.0/GLSL_ES_Specification_3.00.pdf));
the probe does not establish bitwise repeatability for this browser/driver.

The test now exercises both plain and filtered output. Its exact state and
source checks establish overlay removal; the one-code filtered RGB limit
rejects larger differences without requiring bitwise equality of float-filtered
redraws. This is a regression limit for this fixture, not a global error bound
for CRT profiles or arbitrary images. Diagnostic logs are retained under
`.cache/logs/overlay-diagnosis*.log`.

The loading-screen browser test waits for the renderer's shader-ready marker before
requesting its WebGL context. Its earlier motion sampler could call getContext
first during a slow module load, fixing the context's default attributes before
the renderer requested preserveDrawingBuffer and alpha options. After compositing,
readback could then return only zeroes. A regression blocks boot.mjs for 350 ms
and requires zero observer context requests, then checks that the renderer creates
the context with preserveDrawingBuffer true and alpha false. This failed with one
early request before the guard and passes after it; all geometry, margin, glow
and startup assertions remain. The product renderer is unchanged (2026-12-14).

## Download

User decision 2026-12-18: the standalone program can be downloaded from the start
screen. Start Game and Download sit side by side below the logo
([start-screen.mjs](../src/browser/start-screen.mjs), `START_BUTTON`,
`DOWNLOAD_BUTTON`). Download replaces the logo with a platform choice in the same
filtered picture: one entry per archive of
[downloads.mjs](../src/browser/downloads.mjs) (for now Windows, 64-bit), a note that
the unsigned program may raise a Windows warning on its first start, and Back. A small
SHA-256 entry beside each platform opens that archive's checksum file in a new tab. Escape
also returns. Each entry is a link to the archive in the repository's `release`
folder on GitHub, which serves the file directly; Cloudflare's 25 MiB limit per static
file would leave little room for the 21 MB archive. The semantic `#download` button and
the `#downloads` navigation keep the choice reachable by keyboard and screen readers.
`npm run release:standalone` builds the program and writes the archive
([tools/build-standalone.mjs](../tools/build-standalone.mjs)); the archive is stored
without Git LFS so downloads do not count against the LFS bandwidth quota. Beside it,
`Shadowrun-Enhanced-0.2.0-Windows-x64.zip.sha256`, for example, holds the archive's
SHA-256 checksum in the form `sha256sum -c` reads. The release command reads the
version from the executable and updates the download link metadata. On Windows,
`Get-FileHash <file> -Algorithm SHA256` shows the same value.
