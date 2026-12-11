// The tube canvas's WebGL 2 context. Creating a context blocks the page's thread for
// tens of milliseconds, so boot.mjs creates it before the loading animation moves;
// crt.mjs later receives the same context from getContext with the same type.
const CONTEXT_OPTIONS = Object.freeze({
  alpha: false,
  antialias: false,
  depth: false,
  stencil: false,
  premultipliedAlpha: false,
});

export const crtContext = (canvas) => canvas.getContext('webgl2', CONTEXT_OPTIONS);

// Enabling an extension also costs milliseconds; a later query returns the same object.
export function prepareCrtContext(canvas) {
  const gl = crtContext(canvas);
  gl?.getExtension('KHR_parallel_shader_compile');
  gl?.getExtension('EXT_color_buffer_float');
}
