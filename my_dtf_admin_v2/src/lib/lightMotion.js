// Ordinateur sans carte graphique utilisable (rendu logiciel) : les animations décoratives s'arrêtent,
// pour laisser le processeur à PrintExp et au lecteur des machines. Les chiffres restent en direct.
let light = null;
export function lightMotion() {
  if (light !== null) return light;
  try {
    const gl = document.createElement('canvas').getContext('webgl', { failIfMajorPerformanceCaveat: true });
    const info = gl?.getExtension('WEBGL_debug_renderer_info'), name = gl ? String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : '';
    light = !gl || /swiftshader|llvmpipe|software|basic render/i.test(name);
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  }
  catch (_) { light = true; }
  return light;
}
