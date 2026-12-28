// Design venu du studio 3D, gardé dans ce navigateur jusqu'à l'envoi de la commande (il survit à la connexion ou à l'inscription).
const open = () => new Promise((ok, no) => { const r = indexedDB.open('dg-handoff', 1); r.onupgradeneeded = () => r.result.createObjectStore('d'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function run(mode, work) { const db = await open(); try { return await new Promise((ok, no) => { const t = db.transaction('d', mode), r = work(t.objectStore('d')); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error); }); } finally { db.close(); } }
export const readDesign = () => run('readonly', s => s.get('design')).then(d => (d?.v === 1 ? d : null)).catch(() => null);
export const dropDesign = () => run('readwrite', s => s.delete('design')).catch(() => {});

/** Données envoyées au serveur : mêmes chemins à chaque nouvel essai, donc jamais deux commandes. */
export function requestOf(d, uid, f, originals = []) {
  const base = `${uid}/objects/${d.id}/`;
  const ups = [...d.mockups.map((b, i) => ({ path: `${base}m${i + 1}.jpg`, blob: b, type: 'image/jpeg' })), ...d.files.map((x, i) => ({ path: `${base}p${i + 1}.png`, blob: x.blob, type: 'image/png' }))];
  return { ups, p: {
    product: d.product, product_name: String(d.name || d.product).slice(0, 80), color: d.color, color_name: String(d.colorName || '').slice(0, 40), supply: f.supply, note: f.note.trim(),
    sizes: f.sizes.filter(z => z.qty > 0).map(z => ({ size: z.size, qty: z.qty })), places: d.places.slice(0, 40).map(x => ({ name: String(x.name).slice(0, 60), w: x.w })),
    mockups: ups.slice(0, d.mockups.length).map(u => u.path), files: d.files.map((x, i) => ({ path: `${base}p${i + 1}.png`, name: x.name, side: x.side, w: x.w, h: x.h, dpi: x.dpi, alpha: x.alpha, clean: x.clean, fit: x.fit })),
    delivery_mode: f.mode, ship_name: f.name.trim(), ship_phone: f.phone.trim(), ship_wilaya: f.wilaya || '', ship_commune: f.commune || '', ship_address: f.address.trim(),
    need_file: !!d.needFile, originals: originals.map(x => ({ key: x.key, studio: !!x.studio })),
  } };
}
