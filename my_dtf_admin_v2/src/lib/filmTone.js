// Un visuel clair (blanc surtout) ne se voit pas sur un film blanc : on le montre sur un film sombre.
/** px : octets RGBA. Vrai si la partie visible est presque toute claire. */
export function mostlyLight(px) {
  let a = 0, l = 0;
  for (let i = 0; i < px.length; i += 4) { const o = px[i + 3] / 255; if (o < .1) continue; a += o; if (.299 * px[i] + .587 * px[i + 1] + .114 * px[i + 2] > 205) l += o; }
  return a > 0 && l / a > .72;
}
const seen = new Map();
export function isLight(url) {
  if (!seen.has(url)) seen.set(url, (async () => {
    const b = await createImageBitmap(await (await fetch(url)).blob()), k = Math.min(1, 160 / Math.min(b.width, b.height)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.min(400, Math.round(b.width * k))); c.height = Math.max(1, Math.min(400, Math.round(b.height * k)));
    const g = c.getContext('2d', { willReadFrequently: true }), s = c.width / b.width; g.drawImage(b, 0, 0, b.width, Math.min(b.height, c.height / s), 0, 0, c.width, Math.min(c.height, b.height * s)); b.close();
    return mostlyLight(g.getImageData(0, 0, c.width, c.height).data);
  })().catch(() => false));
  return seen.get(url);
}
