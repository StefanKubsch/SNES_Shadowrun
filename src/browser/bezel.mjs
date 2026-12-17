// Static photographic monitor surround. It follows CRT availability/state and
// its own stored preference; image loading never blocks the game or renderer.
// Pixel coordinates in the unchanged square artwork canvas. Cropping its view
// rather than stretching the image preserves the approved monitor proportions.

const PERCENT = 100;
const FRONT = { x: 48, y: 152, width: 1162, height: 920 };
const GLASS = { x: 142, y: 261, width: 972, height: 706 };
const FRONT_ASPECT = FRONT.width / FRONT.height;
const OPENING = {
  x: (GLASS.x - FRONT.x) / FRONT.width,
  y: (GLASS.y - FRONT.y) / FRONT.height,
  width: GLASS.width / FRONT.width,
  height: GLASS.height / FRONT.height,
};
const PICTURE_COVERAGE = 0.98;
const CENTRE = 0.5;
// Visible hole of the artwork (alpha below 16), measured per column: its top
// runs from y 256 (centre) to 262 (corners), its curved lower lip from 969 to
// 947. The hole centre thus varies from 604 to 613, below the GLASS centre
// 614 (user, 2026-12-02: show the picture vertically symmetric). The picture
// centres on 604.5 so the top and bottom margins match at the corners (user,
// 2026-12-03); the lip curves more than the picture's edges, so the bottom
// margin is about 17 artwork pixels larger at the centre. The corner rows 262
// to 947 bound how tall the picture may grow.
const VIEW_TOP = 262,
  VIEW_BOTTOM = 948,
  VIEW_CENTRE = 604.5;
const VIEW = {
  top: (VIEW_TOP - FRONT.y) / FRONT.height,
  bottom: (VIEW_BOTTOM - FRONT.y) / FRONT.height,
  centre: (VIEW_CENTRE - FRONT.y) / FRONT.height,
};

// The surround's front (the visible part of the artwork) as width over height.
export const BEZEL_ASPECT = FRONT_ASPECT;

// The artwork's box in fractions of the front's width and height, for an image of
// the given natural size (the page crops it to the front).
export function bezelImageBox(naturalWidth, naturalHeight) {
  return {
    x: -FRONT.x / FRONT.width,
    y: -FRONT.y / FRONT.height,
    width: naturalWidth / FRONT.width,
    height: naturalHeight / FRONT.height,
  };
}

// The glass opening in fractions of the front's width and height.
export const BEZEL_OPENING = Object.freeze({ ...OPENING });

// Fits the projected factory-raster picture of a CRT layout (crt.layout) into the
// opening, retaining its aspect ratio. The larger canvas crops the surrounding
// PAL/underscan padding behind the cabinet. The reference ignores H.SIZE and V.SIZE,
// so the surround keeps its zoom and those controls move the picture edges inside
// the opening. Returns the canvas box (x, y and width in fractions of the front's
// width or height; its height follows from the canvas aspect), the clip insets of
// the canvas (top, right, bottom, left in fractions of the canvas) and the largest
// H.SIZE/V.SIZE whose picture stays inside the opening.
export function fitBezel(layout) {
  const p = layout.reference ?? layout.bounds ?? layout.picture;
  const width = Math.min(
    (OPENING.width * PICTURE_COVERAGE) / p.width,
    (OPENING.height * PICTURE_COVERAGE * layout.aspect) / (FRONT_ASPECT * p.height),
  );
  const height = (width * FRONT_ASPECT) / layout.aspect;
  const x = OPENING.x + OPENING.width / 2 - (p.x + p.width / 2) * width;
  const y = VIEW.centre - (p.y + p.height / 2) * height;
  // Controls (crt.mjs: units of the reference picture, for every source) at which the
  // picture reaches the visible hole, measured from the centred reference. Curved edges recede as the picture
  // grows, so this linear estimate stays inside.
  const room = (start, end, scale, offset) =>
    Math.min(CENTRE - (start - offset) / scale, (end - offset) / scale - CENTRE);
  return {
    canvas: { x, y, width, height },
    clip: [
      (OPENING.y - y) / height,
      (x + width - OPENING.x - OPENING.width) / width,
      (y + height - OPENING.y - OPENING.height) / height,
      (OPENING.x - x) / width,
    ],
    limits: {
      horizontalSize: room(OPENING.x, OPENING.x + OPENING.width, width, x) / (p.width / 2),
      verticalSize: room(VIEW.top, VIEW.bottom, height, y) / (p.height / 2),
    },
  };
}

export function createBezel(
  surface,
  image,
  button,
  {
    enabled = true,
    onChange,
    label = (selected) => 'Monitor bezel: ' + (selected ? 'on' : 'off'),
  } = {},
) {
  let selected = enabled;
  let available = false;
  let crtEnabled = false;
  let loaded = image.complete && image.naturalWidth > 0;
  let layout;
  // Visible deflection limits while the surround is shown, else null.
  let opening = null;

  function fitPicture() {
    const fit = fitBezel(layout);
    opening = fit.limits;
    surface.style.setProperty('--bezel-canvas-width', `${fit.canvas.width * PERCENT}%`);
    surface.style.setProperty('--bezel-canvas-x', `${fit.canvas.x * PERCENT}%`);
    surface.style.setProperty('--bezel-canvas-y', `${fit.canvas.y * PERCENT}%`);
    surface.style.setProperty('--bezel-aspect', String(FRONT_ASPECT));
    surface.style.setProperty('--bezel-full-width', `${FRONT_ASPECT * PERCENT}dvh`);
    const artwork = bezelImageBox(image.naturalWidth, image.naturalHeight);
    surface.style.setProperty('--bezel-image-x', `${artwork.x * PERCENT}%`);
    surface.style.setProperty('--bezel-image-y', `${artwork.y * PERCENT}%`);
    surface.style.setProperty('--bezel-image-width', `${artwork.width * PERCENT}%`);
    surface.style.setProperty(
      '--bezel-canvas-clip',
      `inset(${fit.clip.map((v) => `${v * PERCENT}%`).join(' ')})`,
    );
  }

  function show() {
    const visible = available && crtEnabled && selected && loaded;
    opening = null;
    if (visible) fitPicture();
    surface.dataset.bezel = visible ? 'on' : 'off';
    image.hidden = !visible;
    button.hidden = !available;
    button.disabled = !crtEnabled || !loaded;
    button.setAttribute('aria-pressed', String(selected));
    button.textContent = label(selected);
  }

  image.addEventListener('load', () => {
    loaded = image.naturalWidth > 0;
    show();
  });
  image.addEventListener('error', () => {
    loaded = false;
    show();
  });
  button.addEventListener('click', () => {
    if (button.disabled) return;
    selected = !selected;
    onChange?.(selected);
    show();
    button.blur();
  });

  return {
    // Largest H.SIZE/V.SIZE whose picture stays inside the opening, or null.
    get limits() {
      return opening && { ...opening };
    },
    sync(crt) {
      available = crt.available;
      crtEnabled = crt.enabled;
      layout = crt.layout;
      if (layout)
        surface.style.setProperty('--picture-full-width', `${layout.aspect * PERCENT}dvh`);
      show();
    },
  };
}
