<script>
  // Matières et couleurs proposées au client (autocollant) : nuancier visuel, disponible / épuisé, ordre.
  import { sb, rpc, errMsg } from '../lib/sb.js';
  import { toast, svcColors } from '../lib/store.js';
  let list = [], orig = {}, busy = false, name = '', hex = '#2fa463', showOff = true;
  async function load() {
    const { data, error } = await sb.from('dtf_option_colors').select('*').order('sort').order('id');
    if (error) return toast(errMsg(error), true);
    list = (data || []).map(c => ({ ...c })); orig = Object.fromEntries(list.map(c => [c.id, JSON.stringify(c)])); svcColors.set(data || []);
  }
  load();
  const changed = c => orig[c.id] !== JSON.stringify(c);
  async function save(c) { busy = true; try { await rpc('dtf_option_color_save', { p_id: c.id, p_name: c.name, p_hex: c.hex, p_active: c.active, p_sort: c.sort }); await load(); toast('حُفظ ' + c.name + ' ✓'); } catch (e) { toast(errMsg(e), true); } busy = false; }
  async function toggle(c) { c.active = !c.active; list = list; await save(c); }
  async function move(i, d) {
    const j = i + d; if (j < 0 || j >= list.length) return;
    const a = list[i], b = list[j]; busy = true;
    try { await rpc('dtf_option_color_save', { p_id: a.id, p_name: a.name, p_hex: a.hex, p_active: a.active, p_sort: j + 1 }); await rpc('dtf_option_color_save', { p_id: b.id, p_name: b.name, p_hex: b.hex, p_active: b.active, p_sort: i + 1 }); await load(); }
    catch (e) { toast(errMsg(e), true); }
    busy = false;
  }
  async function add() { if (!name.trim()) return toast('اكتب اسم اللون', true); busy = true; try { await rpc('dtf_option_color_save', { p_id: null, p_name: name, p_hex: hex, p_active: true, p_sort: list.length + 1 }); name = ''; await load(); toast('أُضيف اللون ✓'); } catch (e) { toast(errMsg(e), true); } busy = false; }
  $: active = list.filter(c => c.active).length;
  $: dupes = (() => { const seen = {}; return list.filter(c => c.active).filter(c => { const k = c.name.trim().toLowerCase().replace(/e$/, ''); if (seen[k]) return true; seen[k] = 1; return false; }); })();
</script>

<section class="ms-panel">
  <div class="ms-head"><div><h3>المواد</h3><p>ثلاثة أنواع بنفس السعر — يختارها الزبون في الخدمات التي فعّلت لها «المادة واللون»</p></div></div>
  <div class="ms-mats">
    <div class="mat clear"><i></i><b>ترانسبارون</b><span>شفاف — بدون لون</span></div>
    <div class="mat matte"><i></i><b>مات</b><span>غير لامع — مع لون</span></div>
    <div class="mat gloss"><i></i><b>بريون</b><span>لامع — مع لون</span></div>
  </div>
</section>

<section class="ms-panel">
  <div class="ms-head">
    <div><h3>الألوان</h3><p><b>{active}</b> متوفر من {list.length} · أوقف اللون إذا نفدت مادته</p></div>
    <label class="row small" style="gap:6px;margin:0"><input type="checkbox" bind:checked={showOff} style="width:auto" /> إظهار الموقوفة</label>
  </div>
  {#if dupes.length}<div class="ms-warn">⚠️ ألوان تبدو مكررة: {dupes.map(c => c.name).join('، ')} — أوقف المكرر حتى لا يظهر للزبون مرتين.</div>{/if}
  <div class="ms-grid">
    {#each list as c, i (c.id)}
      {#if showOff || c.active}
        <div class="sw-card" class:off={!c.active}>
          <label class="swatch" style="background:{c.hex}"><input type="color" bind:value={c.hex} /><span>تغيير</span></label>
          <input class="sw-name" bind:value={c.name} />
          <div class="sw-actions">
            <button class="st {c.active ? 'on' : ''}" disabled={busy} on:click={() => toggle(c)}>{c.active ? 'متوفر' : 'نافد'}</button>
            <button class="mv" disabled={busy || i === 0} title="قبل" on:click={() => move(i, -1)}>→</button>
            <button class="mv" disabled={busy || i === list.length - 1} title="بعد" on:click={() => move(i, 1)}>←</button>
          </div>
          {#if changed(c)}<button class="btn sm block" disabled={busy} on:click={() => save(c)}>حفظ</button>{/if}
        </div>
      {/if}
    {/each}
    <div class="sw-card add">
      <label class="swatch" style="background:{hex}"><input type="color" bind:value={hex} /><span>اختر</span></label>
      <input class="sw-name" bind:value={name} placeholder="لون جديد" on:keydown={e => e.key === 'Enter' && add()} />
      <button class="btn sm block" disabled={busy} on:click={add}>+ إضافة</button>
    </div>
  </div>
</section>

<style>
  .ms-panel { padding: 18px; border-radius: 18px; background: var(--card); border: 1px solid var(--line); display: grid; gap: 12px; }
  .ms-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; flex-wrap: wrap; } .ms-head h3 { margin: 0; color: var(--accent3, #a2eac0); font-size: 15px; } .ms-head p { margin: 2px 0 0; color: var(--muted); font-size: 13px; }
  .ms-mats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
  .mat { display: grid; gap: 3px; justify-items: center; text-align: center; padding: 14px; border-radius: 14px; background: var(--card2, #18241d); border: 1px solid var(--line); } .mat span { color: var(--muted); font-size: 12px; }
  .mat i { width: 44px; height: 44px; border-radius: 12px; margin-bottom: 4px; }
  .mat.clear i { background: repeating-conic-gradient(#ffffff22 0 25%, #ffffff08 0 50%) 0 0/12px 12px; border: 1px dashed #fff5; }
  .mat.matte i { background: #2fa463; } .mat.gloss i { background: linear-gradient(135deg, #2fa463 30%, #c8ffe0 50%, #2fa463 70%); box-shadow: 0 0 14px #2fa46366; }
  .ms-warn { padding: 10px 12px; border-radius: 12px; border: 1px solid #fb923c66; background: #fb923c14; color: #fdba74; font-size: 13px; }
  .ms-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }
  .sw-card { display: grid; gap: 8px; padding: 12px; border-radius: 16px; background: var(--card2, #18241d); border: 1px solid var(--line); transition: opacity .2s; } .sw-card.off { opacity: .5; } .sw-card.add { border-style: dashed; }
  .swatch { position: relative; height: 70px; border-radius: 12px; border: 1px solid #fff3; cursor: pointer; margin: 0; overflow: hidden; display: grid; place-items: end center; }
  .swatch input { position: absolute; inset: 0; opacity: 0; cursor: pointer; width: 100%; height: 100%; }
  .swatch span { font-size: 11px; padding: 2px 8px; margin-bottom: 6px; border-radius: 999px; background: #0008; color: #fff; opacity: 0; transition: opacity .15s; } .swatch:hover span { opacity: 1; }
  .sw-name { text-align: center; font-weight: 700; padding: 8px; }
  .sw-actions { display: flex; gap: 5px; } .st { flex: 1; padding: 7px; border-radius: 10px; font-size: 12px; font-weight: 700; background: #44515a33; color: var(--muted); } .st.on { background: #2fa46326; color: var(--accent3, #a2eac0); }
  .mv { width: 32px; border-radius: 10px; background: var(--card); border: 1px solid var(--line); color: var(--muted); } .mv:disabled { opacity: .3; }
  @media (max-width: 600px) { .ms-mats { grid-template-columns: 1fr; } }
</style>
