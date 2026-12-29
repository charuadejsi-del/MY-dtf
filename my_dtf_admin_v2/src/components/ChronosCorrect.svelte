<script>
  // NEXUS CHRONOS — correction drawer: add a missing punch, cancel a wrong one, or close a day without hours.
  // Every change is audited server-side (actor + reason) and refused on saved payroll days.
  import { onMount } from 'svelte';
  import { rpc } from '../lib/sb.js';
  import { previewDay, addTimes, hasAutoEntry, validReason, correctionError, algiersClock, stillWorking } from '../lib/chronosCorrect.js';
  import { hm } from '../lib/chronosView.js';
  import { algeriaDay } from '../lib/chronosPersonnel.js';
  export let target; // {worker?, serial?, pin?, name, day, rate?}
  export let onClose = () => {};
  export let onSaved = () => {};

  let pins = [], current = null, loading = true, loadError = '', saving = false, saveError = '', done = '';
  let tab = 'add', entry = '', exit = '', reason = '', drop = new Set();

  const da = c => c == null ? '—' : (c / 100).toLocaleString('fr-DZ', { maximumFractionDigits: 0 }) + ' دج';

  async function load() {
    loading = true; loadError = '';
    try {
      if (target.worker) {
        pins = await rpc('chronos_worker_day', { p_worker: target.worker, p_day: target.day }) || [];
      } else {
        const events = await rpc('chronos_events', { p_day: target.day, p_serial: target.serial, p_pin: target.pin }) || [];
        pins = [{ serial: target.serial, pin: target.pin, locked: false, events, anomalies: [] }];
      }
      const keep = current && pins.find(p => p.serial === current.serial && p.pin === current.pin);
      current = keep || pins[0] || null;
      if (current && !current.events.some(e => !e.ignored)) tab = 'add';
    } catch (e) { loadError = correctionError(e); }
    finally { loading = false; }
  }
  onMount(load);

  $: events = current?.events || [];
  $: live = events.filter(e => !e.ignored && e.source !== 'auto');
  $: added = tab === 'add' ? addTimes(target.day, entry, exit, hasAutoEntry(events)) : null;
  $: action = tab === 'add' ? (added?.times ? { kind: 'add', times: added.times } : null)
            : tab === 'ignore' ? (drop.size ? { kind: 'ignore', ids: [...drop] } : null)
            : { kind: 'close' };
  $: before = previewDay(events, null, target.rate);
  $: working = stillWorking(before, target.day, algeriaDay());
  $: after = action ? previewDay(events, action, target.rate) : null;
  $: canSave = !!current && !current.locked && !!action && validReason(reason) && !saving;
  $: span = timeline(events, after);

  function timeline(evs, prev) {
    const pts = evs.map(e => Date.parse(e.at)).concat((action?.kind === 'add' ? action.times : []).map(t => Date.parse(t)));
    const lo = Math.min(Date.parse(target.day + 'T06:00:00+01:00'), ...pts), hi = Math.max(Date.parse(target.day + 'T20:00:00+01:00'), ...pts);
    const pos = t => (100 * (Date.parse(t) - lo) / (hi - lo || 1));
    return { pos, start: algiersClock(new Date(lo).toISOString()), end: algiersClock(new Date(hi).toISOString()) };
  }
  function toggle(id) { const s = new Set(drop); s.has(id) ? s.delete(id) : s.add(id); drop = s; }
  function pick(k) { tab = k; saveError = ''; drop = new Set(); }

  async function save() {
    if (!canSave) return;
    saving = true; saveError = ''; done = '';
    const why = reason.trim();
    try {
      if (tab === 'add') for (const t of action.times) await rpc('chronos_punch_add', { p_serial: current.serial, p_pin: current.pin, p_at: t, p_reason: why });
      else if (tab === 'ignore') for (const id of action.ids) await rpc('chronos_punch_ignore', { p_event: id, p_ignore: true, p_reason: why });
      else await rpc('chronos_day_close', { p_serial: current.serial, p_pin: current.pin, p_day: target.day, p_reason: why });
      done = 'تم حفظ التصحيح وأُعيد حساب اليوم.';
      entry = ''; exit = ''; reason = ''; drop = new Set();
      await load(); onSaved();
    } catch (e) { saveError = correctionError(e); await load(); }
    finally { saving = false; }
  }
  async function restore(e) {
    if (saving) return;
    // window.prompt is blocked in the Windows app: the reason comes from the drawer's reason field.
    if (!validReason(reason)) { saveError = 'اكتب سبب الإرجاع في حقل «السبب» ثم اضغط «إرجاع».'; return; }
    saving = true; saveError = ''; done = '';
    try { await rpc('chronos_punch_ignore', { p_event: e.id, p_ignore: false, p_reason: reason.trim() }); reason = ''; done = 'أُرجعت البصمة وأُعيد حساب اليوم.'; await load(); onSaved(); }
    catch (x) { saveError = correctionError(x); }
    finally { saving = false; }
  }
  const src = e => e.source === 'auto' ? 'تلقائي' : e.source === 'manual' ? 'تصحيح' : e.source === 'historical' ? 'أرشيف الجهاز' : 'مباشر';
  function key(ev) { if (ev.key === 'Escape') onClose(); }
</script>

<svelte:window on:keydown={key}/>
<div class="cc-back" role="presentation" on:click|self={onClose}>
  <aside class="cc" dir="rtl" role="dialog" aria-modal="true" aria-label="تصحيح بصمات اليوم">
    <header class="cc-head">
      <div>
        {#if working}<span class="cc-tag">يعمل الآن</span>{:else if before.review}<span class="cc-tag amber">يحتاج مراجعة</span>{:else}<span class="cc-tag">مكتمل</span>{/if}
        <h2>{target.name}</h2>
        <p>{target.day}{#if current} · رقم الآلة #{current.pin}{/if}{#if target.rate != null} · {da(target.rate)} / ساعة{/if}</p>
      </div>
      <button class="cc-x" aria-label="إغلاق" on:click={onClose}>✕</button>
    </header>

    {#if loading && !current}<div class="spinner"></div>
    {:else if loadError}<div class="notice red">{loadError}</div><button class="btn quiet" on:click={load}>إعادة المحاولة</button>
    {:else if !current}<div class="notice">لا يوجد رقم آلة مربوط بهذا العامل في هذا التاريخ. اربطه أولاً من «الربط».</div>
    {:else}
      {#if pins.length > 1}<select aria-label="رقم الآلة" on:change={e => { current = pins[+e.currentTarget.value]; drop = new Set(); }}>{#each pins as p, i}<option value={i} selected={p === current}>#{p.pin}</option>{/each}</select>{/if}
      {#if current.locked}<div class="notice red small">هذا اليوم داخل كشف أجر محفوظ؛ التصحيح مقفل.</div>{/if}

      <section class="cc-card">
        <div class="cc-row"><b>بصمات اليوم</b><small class="faint">{span.start} — {span.end}</small></div>
        <div class="cc-track">
          {#each before.sessions as s}{#if s.out_at}<span class="cc-bar" class:bad={!s.ok} style="right:{span.pos(s.in_at)}%;width:{span.pos(s.out_at) - span.pos(s.in_at)}%"></span>{/if}{/each}
          {#each events as e}<span class="cc-dot" class:off={e.ignored} class:man={e.source === 'manual'} class:drop={drop.has(e.id)} style="right:{span.pos(e.at)}%" title={algiersClock(e.at)}></span>{/each}
          {#if action?.kind === 'add'}{#each action.times as t}<span class="cc-dot new" style="right:{span.pos(t)}%" title={algiersClock(t)}></span>{/each}{/if}
        </div>
        <div class="cc-list">
          {#each events as e (e.id)}
            <div class="cc-ev" class:off={e.ignored}>
              <b class="ltr">{algiersClock(e.at)}</b><span>{src(e)}{e.ignored ? ' · ملغاة' : ''}</span>
              {#if e.note}<small class="faint" title={e.note}>{e.note}</small>{/if}
              {#if e.ignored && !current.locked}<button class="btn quiet sm" disabled={saving} on:click={() => restore(e)}>إرجاع</button>{/if}
            </div>
          {:else}<p class="faint small">لا توجد بصمات في هذا اليوم.</p>{/each}
        </div>
      </section>

      <div class="cc-tabs" role="tablist">
        <button role="tab" class:on={tab === 'add'} on:click={() => pick('add')}>إضافة بصمة ناقصة</button>
        <button role="tab" class:on={tab === 'ignore'} disabled={!live.length} on:click={() => pick('ignore')}>إلغاء بصمة خاطئة</button>
        <button role="tab" class:on={tab === 'close'} disabled={!before.review} on:click={() => pick('close')}>إغلاق بدون ساعات</button>
      </div>

      {#if tab === 'add'}
        <div class="cc-grid">
          <label>وقت الدخول<input type="time" bind:value={entry} class="ltr"/></label>
          <label>وقت الخروج<input type="time" bind:value={exit} class="ltr"/></label>
        </div>
        <p class="tiny faint">املأ الحقل الناقص فقط. مثال: دخل وبصم ونسي الخروج ← املأ «الخروج».</p>
        {#if added?.error && (entry || exit)}<p class="red small">{added.error}</p>{/if}
      {:else if tab === 'ignore'}
        <p class="small">اختر البصمة الخاطئة (مكررة أو بالخطأ):</p>
        <div class="cc-pick">{#each live as e (e.id)}<button class:on={drop.has(e.id)} on:click={() => toggle(e.id)}><b class="ltr">{algiersClock(e.at)}</b><small>{src(e)}</small></button>{/each}</div>
      {:else}
        <p class="small">تُلغى بصمات الجلسة غير المكتملة ويُغلق اليوم بدون ساعات لهذه الجلسة. الجلسات المكتملة تبقى.</p>
      {/if}

      <label class="cc-reason">السبب (إلزامي)
        <input bind:value={reason} maxlength="200" placeholder="مثال: نسي البصمة، أكّد المسؤول خروجه 17:00"/>
      </label>

      <section class="cc-preview" class:ok={after && !after.review} class:warn={after?.review}>
        <div><small>المدة</small><b class="ltr">{after ? hm(after.minutes) : hm(before.minutes)}</b></div>
        <div><small>الأجر</small><b>{after ? da(after.amount) : da(before.amount)}</b></div>
        <div><small>الحالة</small><b>{!after && working ? 'يعمل الآن' : (after || before).review ? 'مراجعة' : 'مكتمل'}</b></div>
        <p class="tiny">{after ? 'معاينة بعد التصحيح · الخادم يعيد الحساب عند الحفظ' : 'الوضع الحالي · اختر تصحيحاً لرؤية النتيجة'}</p>
      </section>

      {#if saveError}<div class="notice red small" role="alert">{saveError}</div>{/if}
      {#if done}<div class="teal small" role="status">{done}</div>{/if}
    {/if}

    <footer class="cc-foot">
      <button class="btn ok grow" disabled={!canSave} on:click={save}>{saving ? 'جارٍ الحفظ…' : 'حفظ التصحيح'}</button>
      <button class="btn quiet" on:click={onClose}>إغلاق</button>
    </footer>
    <p class="tiny faint">يُسجَّل في سجل التدقيق: من صحّح، متى، ولماذا. الأيام المدفوعة محمية.</p>
  </aside>
</div>

<style>
  .cc-back{position:fixed;inset:0;z-index:80;background:#020805b3;backdrop-filter:blur(3px);display:flex;justify-content:flex-start}
  .cc{width:min(460px,100%);height:100%;overflow:auto;background:linear-gradient(180deg,#121B16,#0B120E);border-left:1px solid var(--line2);padding:20px;display:flex;flex-direction:column;gap:14px;box-shadow:-20px 0 60px #0008;animation:cc-in .18s ease-out}
  @keyframes cc-in{from{transform:translateX(-30px);opacity:0}to{transform:none;opacity:1}}
  .cc-head{display:flex;justify-content:space-between;align-items:flex-start;gap:10px}
  .cc-head h2{margin:4px 0 2px;font-size:1.25rem}.cc-head p{margin:0;color:var(--muted);font-size:.85rem}
  .cc-tag{font-size:.72rem;font-weight:700;color:var(--accent2)}.cc-tag.amber{color:var(--amber)}
  .cc-x{width:34px;height:34px;border-radius:10px;border:1px solid var(--line2);background:var(--card2);color:var(--muted)}
  .cc-card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:12px}
  .cc-row{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px}
  .cc-track{position:relative;height:22px;margin:8px 4px 12px;background:#0B120E;border-radius:11px;border:1px solid var(--line)}
  .cc-bar{position:absolute;top:6px;height:8px;border-radius:4px;background:var(--accent)}.cc-bar.bad{background:var(--amber)}
  .cc-dot{position:absolute;top:3px;width:14px;height:14px;margin-right:-7px;border-radius:50%;background:var(--accent2);border:2px solid #0B120E}
  .cc-dot.man{background:var(--blue)}.cc-dot.off{background:#3a4a40}.cc-dot.drop{background:var(--red)}
  .cc-dot.new{background:transparent;border:2px dashed var(--amber)}
  .cc-list{display:flex;flex-direction:column;gap:6px}
  .cc-ev{display:flex;align-items:center;gap:10px;padding:6px 8px;border-radius:10px;background:#0E1612}
  .cc-ev.off{opacity:.55;text-decoration:line-through}.cc-ev small{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .cc-ev .btn{text-decoration:none}
  .cc-tabs{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
  .cc-tabs button{padding:9px 6px;border-radius:12px;border:1px solid var(--line2);background:var(--card2);color:var(--muted);font-size:.8rem;font-weight:600}
  .cc-tabs button.on{border-color:var(--accent);background:var(--accent-soft);color:var(--accent3)}.cc-tabs button:disabled{opacity:.4}
  .cc-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}.cc-grid label,.cc-reason{display:flex;flex-direction:column;gap:5px;font-size:.82rem;color:var(--muted)}
  .cc-pick{display:flex;flex-wrap:wrap;gap:8px}
  .cc-pick button{display:flex;flex-direction:column;align-items:center;padding:8px 14px;border-radius:12px;border:1px solid var(--line2);background:var(--card2);color:var(--text)}
  .cc-pick button.on{border-color:var(--red);background:#F05A5A1f}
  .cc-preview{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;padding:14px;border-radius:14px;border:1px dashed var(--line2);background:var(--card)}
  .cc-preview.ok{border:1px solid var(--accent-line);background:#2FA46314}.cc-preview.warn{border:1px solid #FBBF2466;background:#FBBF2412}
  .cc-preview small{display:block;color:var(--muted);font-size:.72rem}.cc-preview b{font-size:1.15rem}.cc-preview p{grid-column:1/-1;margin:0;color:var(--faint)}
  .cc-foot{display:flex;gap:8px;margin-top:auto;padding-top:8px}.cc-foot .grow{flex:1}
</style>
