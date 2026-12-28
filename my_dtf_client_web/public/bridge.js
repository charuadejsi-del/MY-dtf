// Reçoit le design du studio (pro.debiebgraphicpro.com) et le garde dans ce navigateur, rien d'autre.
(() => {
  const PRO = 'https://pro.debiebgraphicpro.com';
  if (parent === window) { location.replace('/'); return; }
  const blobs = d => [...d.mockups, ...d.files.map(f => f && f.blob), ...(d.originals || []).map(f => f.blob)];
  const good = d => d && d.v === 1 && /^[0-9a-f-]{36}$/.test(d.id) && /^[a-z]{2,20}$/.test(d.product)
    && [d.sizes, d.places, d.files, d.mockups].every(Array.isArray) && d.files.length > 0 && d.files.length <= 4 && d.mockups.length > 0 && d.mockups.length <= 4
    && (d.originals === undefined || (Array.isArray(d.originals) && d.originals.length <= 8 && d.originals.every(f => f && typeof f.name === 'string')))
    && blobs(d).every(b => b instanceof Blob) && blobs(d).reduce((n, b) => n + b.size, 0) < 300e6;
  addEventListener('message', e => {
    if (e.origin !== PRO || e.source !== parent || !e.data || e.data.dg !== 'design') return;
    const say = m => parent.postMessage(m, PRO), d = e.data.d;
    if (!good(d)) { say({ dg: 'fail' }); return; }
    const r = indexedDB.open('dg-handoff', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('d'); r.onerror = () => say({ dg: 'fail' });
    r.onsuccess = () => { const t = r.result.transaction('d', 'readwrite'); t.objectStore('d').put(d, 'design'); t.oncomplete = () => { r.result.close(); say({ dg: 'saved', id: d.id }); }; t.onerror = t.onabort = () => say({ dg: 'fail' }); };
  });
  parent.postMessage({ dg: 'bridge' }, PRO);
})();
