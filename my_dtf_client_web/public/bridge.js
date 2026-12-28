// Reçoit le design du studio (pro.debiebgraphicpro.com) et le garde dans ce navigateur, rien d'autre.
(() => {
  const PRO = 'https://pro.debiebgraphicpro.com';
  if (parent === window) { location.replace('/'); return; }
  const good = d => d && d.v === 1 && /^[0-9a-f-]{36}$/.test(d.id) && /^[a-z]{2,20}$/.test(d.product)
    && [d.sizes, d.places, d.files, d.mockups].every(Array.isArray) && d.files.length > 0 && d.files.length <= 4 && d.mockups.length > 0 && d.mockups.length <= 4
    && [...d.mockups, ...d.files.map(f => f && f.blob)].every(b => b instanceof Blob) && [...d.mockups, ...d.files.map(f => f.blob)].reduce((n, b) => n + b.size, 0) < 80e6;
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
