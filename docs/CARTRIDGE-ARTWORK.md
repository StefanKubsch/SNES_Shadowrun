# Loading-screen cartridge artwork

User reference and direction, 2026-11-29:
[ShadowrunCartridge.png](../Ressources/ShadowrunCartridge.png). The photograph
defines the visible front proportions, label placement, grip and screws.
The user also requested a closer label interpretation and subsequently chose
the vivid green of the first image variant for the entire loading animation.

## Front geometry

[loading-animation.mjs](../src/browser/loading-animation.mjs) keeps the shell's
existing approximate 127 by 92 model-unit footprint and insertion movement.
The photograph is a front reference, not a measured CAD drawing; thickness
and rear details remain the existing approximation.

- Six side notches replace five on each edge. Their 60.2 to 85.25 vertical
  range matches the six visible recesses; twelve samples per notch give a
  smooth profile instead of a short angular zigzag.
- The outer label recess becomes 109.2 by 40.5, with an inner opening of
  107.8 by 39 and an image quad of 106.8 by 37.7. Its red pulse border shares
  the same dimensions instead of retaining the former independent rectangle.
- The three-part grip is a shallower capsule: outer height 9.2 instead of
  10.8, inner height 6.6 instead of 8.3. Each section has six fine ribs.
  The separators are spaced at plus/minus 12.7.
- The screw recesses retain their positions. Their heads shrink from 4.2 to
  3.8, with smaller six-lobed gamebit details.

The surfaces, recesses and screws remain real depth-tested geometry; insertion
occludes them through the console rather than hiding individual parts manually.

## Label and color

Final full-resolution asset:
[shadowrun-cartridge-label-wireframe-v3.png](../Ressources/shadowrun-cartridge-label-wireframe-v3.png).
It was made with the built-in `image_gen` tool through the `imagegen` skill,
using the user's original photograph as the reference. It replaces the earlier
simplified cartoon label with a more detailed green contour interpretation.
It is generated artwork based on the original, not a pixel-exact tracing.

The selected image was packed with the browser's WebP encoder at 640 by 226,
quality 0.85, and embedded into the renderer: 55,992 bytes before base64,
replacing the previous 30,992-byte texture. The original 2,086,075-byte PNG
is a source artifact only and is not shipped by `build:web`. Loading needs
no additional image request or full-resolution PNG decode. Filtering and
resizing are asset packing; the creative image edits used `image_gen`.

The whole loader now uses saturated neon green: the texture, console and
cartridge contours, cached vector wordmarks, other legends and inline PVM
surround. The red power LED and the data-gated label pulse retain their
existing colors and timing. Game/start-screen palettes are separate.

The initial generated label was vivid green. A second edit removed an invented
small signature and tried a muted green; the user preferred the vivid version.
The final edit restores that palette without the invented text. Intermediate
variants are not maintained in the repository.

## Final image-edit prompt

Built-in edit mode; target: corrected muted-green label; supporting input:
the first vivid-green variant. Final prompt:

> Precise color-only edit. Image 1 is the target: the corrected muted green
> Shadowrun label, already without an invented signature. Image 2 is ONLY the
> desired vivid saturated neon-green palette reference. Keep EVERY figure,
> line, word, position, border and proportion in Image 1 unchanged. Recolor
> its muted mint contour lines and text to the same punchy bright saturated
> green as Image 2, near #14ff00, against the same nearly black #020503
> background. Bright green only; no white, mint, red, extra glow or CRT
> effects. Do not copy any content from Image 2: specifically NEVER
> reintroduce the invented DM/TM/93 signature at the bottom, no signatures or
> added words. This remains a flat, edge-to-edge horizontal sticker texture
> around 2.82:1, no padding or plastic shell. Change only the green palette
> and preserve the entire existing corrected artwork.
