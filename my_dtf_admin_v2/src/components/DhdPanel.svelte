<script>
  // Livraison : sociétés EcoTrack (Expedia, DHD) et Yalidine (clés saisies ici), société par défaut, tarifs, suivi.
  import { sb, q, invokeDhd, errMsg } from '../lib/sb.js';
  import { toast } from '../lib/store.js';
  import { da, dt, num } from '../lib/fmt.js';
  import Icon from './Icon.svelte';
  let st = null, rates = [], wil = {}, busy = '', open = false, err = '';
  let yId = '', yToken = '', yFrom = '', editKeys = false;
  async function load() {
    try {
      st = await invokeDhd({ action: 'status' }); yFrom = st.yalidine_from || 'Alger';
      const [r, w] = await Promise.all([q(sb.from('dtf_ship_rates').select('*').order('wilaya_code')), q(sb.from('dtf_wilayas').select('code,ar'))]);
      rates = r; wil = Object.fromEntries(w.map(x => [x.code, x.ar]));
    } catch (e) { err = errMsg(e); }
  }
  load();
  $: def = st?.carriers?.find(c => c.key === st.default_carrier);
  async function setDefault(k) {
    if (k === st.default_carrier) return;
    busy = 'def'; err = '';
    try { await invokeDhd({ action: 'set_default', carrier: k }); await load(); if (st.carriers.find(c => c.key === k)?.configured) await run('sync', r => `أصبحت ${r.carrier} الشركة الافتراضية — جُلبت أسعار ${r.rates} ولاية`); }
    catch (e) { err = errMsg(e); }
    busy = '';
  }
  async function saveKeys() {
    busy = 'keys'; err = '';
    try {
      await invokeDhd({ action: 'set_keys', api_id: yId, api_token: yToken }); yId = ''; yToken = ''; editKeys = false;
      toast('حُفظ مفتاحا ياليدين — الاتصال يعمل'); await load();
    } catch (e) { err = errMsg(e); }
    busy = '';
  }
  async function saveFrom() {
    busy = 'from'; err = '';
    try { await invokeDhd({ action: 'set_from', from: yFrom }); toast('حُفظت ولاية الإرسال — أعد المزامنة لتحديث الأسعار'); await load(); }
    catch (e) { err = errMsg(e); }
    busy = '';
  }
  async function run(action, msg) {
    busy = action; err = '';
    try { const r = await invokeDhd({ action }); toast(msg(r)); await load(); }
    catch (e) { err = errMsg(e); }
    busy = '';
  }
</script>

<div class="card" style="margin-top:12px">
  <div class="section-title"><div>التوصيل<span class="sub">الإرسال من {st?.default_carrier === 'yalidine' ? (st?.yalidine_from || 'Alger') : (st?.origin || 'عين الدفلى')} — تأخذ الطرود بنفسك إلى مكتب الشركة</span></div></div>
  {#if st}
    <label>الشركة الافتراضية — منها أسعار التوصيل وإليها تُرسل الطرود</label>
    <div class="seg">{#each st.carriers as c}<button class:on={c.key === st.default_carrier} disabled={!!busy} on:click={() => setDefault(c.key)}>{c.name} <span class="tiny" style="opacity:.8">{c.configured ? '✓' : '— بدون مفتاح'}</span></button>{/each}</div>
    {#if def?.key === 'yalidine'}
      {#if !def.configured || editKeys}
        <div class="notice small" style="margin-top:10px">أدخل مفتاحي الـ API من حسابك على ياليدين (الإعدادات ← API). يُحفظان في السيرفر فقط ولا يظهران مرة أخرى. لا ترسلهما في الدردشة.</div>
        <div class="grid g2 stack" style="margin-top:8px">
          <div><label for="yid">API ID</label><input id="yid" dir="ltr" autocomplete="off" bind:value={yId} /></div>
          <div><label for="ytk">API Token</label><input id="ytk" dir="ltr" type="password" autocomplete="new-password" bind:value={yToken} /></div>
        </div>
        <div class="row" style="margin-top:8px"><button class="btn sm" disabled={!!busy || !yId.trim() || !yToken.trim()} on:click={saveKeys}>{busy === 'keys' ? '...' : 'حفظ واختبار'}</button>
          {#if editKeys}<button class="btn quiet sm" on:click={() => (editKeys = false)}>إلغاء</button>{/if}</div>
      {:else}
        <div class="row wrap" style="margin-top:10px;gap:8px"><span class="chip c-green">مفتاحا ياليدين مضافان ✓</span><button class="btn quiet sm" on:click={() => (editKeys = true)}>تغيير المفتاحين</button></div>
      {/if}
      <div class="row" style="margin-top:10px;gap:6px;align-items:end">
        <div class="grow"><label for="yfr">ولاية الإرسال (كما عند ياليدين)</label><input id="yfr" dir="ltr" bind:value={yFrom} /></div>
        <button class="btn quiet sm" disabled={!!busy || !yFrom.trim() || yFrom === st.yalidine_from} on:click={saveFrom}>حفظ</button>
      </div>
    {:else if def && !def.configured}
      <div class="notice warn small" style="margin-top:10px">أضف مفتاح {def.name} في Supabase: <b>Edge Functions ← Secrets</b>، الاسم <b class="ltr">{def.secret}</b> والقيمة مفتاحك من حساب {def.name}. لا ترسل المفتاح في الدردشة.</div>
    {/if}
  {/if}
  {#if st}
    <div class="grid g3" style="margin-top:12px">
      <div class="tint k-gold"><Icon name="coins" size={20} /><div><b class="v num">{num(st.rates)}</b><div class="l">ولاية لها سعر{#if rates[0]?.carrier} — أسعار {rates[0].carrier === 'yalidine' ? 'Yalidine' : rates[0].carrier === 'dhd' ? 'DHD' : 'Expedia'}{/if}</div></div></div>
      <div class="tint k-blue"><Icon name="refresh" size={20} /><div><b class="v small">{st.last_sync ? dt(st.last_sync) : '—'}</b><div class="l">آخر مزامنة للأسعار</div></div></div>
      <div class="tint k-teal"><Icon name="truck" size={20} /><div><b class="v small">{st.last_track ? dt(st.last_track) : '—'}</b><div class="l">آخر تحديث للطرود (كل 30 د)</div></div></div>
    </div>
    {#if st.last_error}<div class="notice bad small" style="margin-top:10px">آخر خطأ: {st.last_error}</div>{/if}
  {/if}
  {#if err}<div class="notice bad small" style="margin-top:10px">{err}</div>{/if}
  <div class="row wrap" style="margin-top:12px">
    <button class="btn ghost sm" disabled={!!busy || !def?.configured} on:click={() => run('test', r => `الاتصال بـ ${r.carrier} يعمل (${r.host || ''})`)}>{busy === 'test' ? '...' : 'اختبار الاتصال'}</button>
    <button class="btn sm" disabled={!!busy || !def?.configured} on:click={() => run('sync', r => `${r.carrier}: جُلبت أسعار ${r.rates} ولاية و${r.communes} بلدية${r.centers ? ` و${r.centers} مكتب` : ''}`)}>{busy === 'sync' ? (def?.key === 'yalidine' ? 'جارٍ… (قرابة دقيقتين)' : '...') : 'مزامنة البلديات والأسعار'}</button>
    <button class="btn quiet sm" disabled={!!busy || !def?.configured} on:click={() => run('track', r => `فُحص ${r.checked} طرد — ${r.updated} تغيير${r.errors?.length ? ' — ' + r.errors.join('، ') : ''}`)}>{busy === 'track' ? '...' : 'تحديث حالة الطرود الآن'}</button>
    {#if rates.length}<button class="btn quiet sm" on:click={() => (open = !open)}>{open ? 'إخفاء' : 'عرض'} الأسعار</button>{/if}
  </div>
  <p class="faint tiny" style="margin-top:8px">{#if def?.key === 'yalidine'}مع ياليدين: سعر التوصيل حسب البلدية (المنزل أو المكتب) يضيفه ياليدين ويدفعه الزبون للموزّع، ولا يُضاف إلى مبلغ الطلبية. تُحدَّث الأسعار وحدها كل ليلة، وحالة الطرود كل 30 دقيقة.{:else}سعر التوصيل يُحسب تلقائياً عند الطلب من أسعار الشركة الافتراضية (المنزل أو المكتب) ويدفعه الزبون. تُحدَّث الأسعار وحدها كل ليلة.{/if}</p>
  {#if open}
    <div class="table-wrap" style="margin-top:10px;max-height:340px;overflow-y:auto"><table><tbody>
      <tr><th>الولاية</th><th>المنزل</th><th>المكتب</th><th>الإرجاع</th></tr>
      {#each rates as r}<tr><td>{String(r.wilaya_code).padStart(2, '0')} {wil[r.wilaya_code] || r.name || ''}</td><td>{r.home != null ? da(r.home) : '—'}</td><td>{r.desk != null ? da(r.desk) : '—'}</td><td>{r.retour != null ? da(r.retour) : '—'}</td></tr>{/each}
    </tbody></table></div>
  {/if}
</div>
