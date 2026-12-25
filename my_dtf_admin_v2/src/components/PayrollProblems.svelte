<script>
  // Lecture seule : où sont les problèmes de paie (bannière + carte ouvrier × jour + détail).
  import { da } from '../lib/fmt.js';
  export let counted = true;        // faux : mois avant la date de début, hors calcul du profit
  export let problems = null;      // résultat de dtf_payroll_problems
  export let error = '';
  export let payroll = null;       // résultat de dtf_payroll_cost_report
  export let days = [];            // ['AAAA-MM-JJ', ...]
  export let missing = 0;          // estimation du salaire manquant (DA)
  export let onRefresh = () => {};

  const BAD = ['no_punch', 'incomplete', 'long', 'review', 'no_rate'];
  const LBL = { no_punch: 'بلا بصمة', incomplete: 'بصمة ناقصة', long: 'مدة طويلة', review: 'تحتاج مراجعة', no_rate: 'بلا سعر ساعة', ok: 'سليم', closed: 'سليم (مقفل)', none: 'لم يعمل' };
  const COL = ['#6FE3A0|#1E7A47', '#F2D49B|#A47A2C', '#8DB8FF|#2F5FB3', '#C4B5FD|#6D28D9', '#FDE047|#CA8A04', '#F472B6|#BE185D'];
  const NOTE = {
    no_punch: 'لا توجد أي بصمة دخول أو خروج لهذا اليوم. إن كان العامل قد اشتغل فعلاً فصحّح حضوره في سجل الأجور، وإن لم يشتغل فاعتمده يوم غياب.',
    incomplete: 'سُجّل الدخول أو الخروج فقط. أضف الوقت الناقص ليُحسب الأجر بسعر الساعة.',
    long: 'مدة طويلة تتجاوز الحد المعتاد، ويُرجّح أنه نسي تسجيل الخروج. راجع الوقت الحقيقي أو اعتمد المدة كما هي.',
    review: 'هذا اليوم يحتاج مراجعة قبل اعتماد أجره.',
    no_rate: 'لا يوجد سعر ساعة لهذا العامل. حدّده في سجل الأجور.',
    ok: 'حضور محسوب بسعر الساعة. لا شيء يحتاج مراجعة.', closed: 'يوم ضمن فترة أجور مقفلة.', none: 'لا حضور في هذا اليوم. ليس مشكلة محاسبية.' };

  let sel = null; // { w, d }
  $: workers = (problems?.workers || []).map((w, i) => {
    const by = Object.fromEntries((w.lines || []).map(l => [l.day, l]));
    const bad = (w.lines || []).filter(l => BAD.includes(l.status)).length;
    const [c1, c2] = COL[i % COL.length].split('|');
    return { ...w, by, bad, c1, c2, ini: (w.name || '؟').replace(/^عامل\s*/, '').trim().charAt(0) || '؟' };
  });
  $: okWorkers = workers.filter(w => w.bad === 0 && w.rate != null).length;
  $: shownW = workers.filter(w => w.bad > 0 || w.rate == null);
  $: counts = problems?.counts || null;
  $: total = +counts?.total || 0;
  $: okN = +counts?.ok || 0;
  $: done = okN + total ? Math.round((okN / (okN + total)) * 100) : 100;
  $: noRate = +payroll?.workers_without_rate || 0;
  $: noEntries = payroll && !(+payroll.entries > 0);
  $: show = !!problems && (total > 0 || noRate > 0 || noEntries);
  $: firstBad = (() => { for (const w of shownW) for (const d of days) if (BAD.includes(w.by[d]?.status)) return { w: w.id, d }; const z = shownW.find(w => w.rate == null); return z && days.length ? { w: z.id, d: days[0] } : null; })();
  $: cur = sel || firstBad;
  $: curW = workers.find(w => w.id === cur?.w);
  $: curL = curW?.by[cur?.d];
  $: curSt = curL ? curL.status : curW?.rate == null ? 'no_rate' : 'none';
  const cls = st => (BAD.includes(st) ? 'bad ' + st : st === 'ok' || st === 'closed' ? 'ok' : 'none');
  const hrs = mn => (mn == null ? '—' : (mn / 60).toFixed(1) + ' س');
  const dayNo = d => String(+d.slice(8));
  const dm = d => d?.slice(8) + '/' + d?.slice(5, 7);
</script>

{#if error}<div class="notice warn small" style="margin:12px 0">تعذّر تحميل تفاصيل المشاكل: {error}</div>{/if}

{#if show}
<section class="pp-banner">
  <div class="ring" style="--p:{done * 3.6}deg"><div class="in"><b class="num">{done}%</b><small>اكتمال الأجور</small></div></div>
  <div class="txt">
    <div class="ttl"><span class="tag">تنبيه</span><h3>{counted ? 'التقرير معروض، لكنه غير مكتمل' : 'أيام في سجل الأجور تحتاج مراجعة'}</h3></div>
    <p>
      {#if total > 0}<b class="num hi">{total}</b> يوم عامل تحتاج مراجعة عند <b class="num hi">{counts.workers}</b> عمال. تُحتسب بأجر <b class="num">0</b> إلى أن تُراجَع، {#if counted}لذلك الأجور ناقصة والربح أعلى من الحقيقي بنحو <b class="num hi">{da(missing)}</b>.{:else}لذلك أجور العمال ناقصة بنحو <b class="num hi">{da(missing)}</b>.{/if}
      {:else if noRate > 0}هناك <b class="num hi">{noRate}</b> عمال نشطين دون سعر ساعة، فأجورهم غير محسوبة.
      {:else}لا توجد ساعات عمل مؤكدة لهذه الفترة، لذلك الأجور صفر.{/if}
    </p>
    <div class="chips">
      {#if +counts?.no_punch}<span class="chip r">بلا بصمة <b class="num">{counts.no_punch}</b></span>{/if}
      {#if +counts?.incomplete}<span class="chip r">بصمة ناقصة <b class="num">{counts.incomplete}</b></span>{/if}
      {#if +counts?.long}<span class="chip a">مدة طويلة <b class="num">{counts.long}</b></span>{/if}
      {#if +counts?.review}<span class="chip a">تحتاج مراجعة <b class="num">{counts.review}</b></span>{/if}
      {#if noRate > 0 || +counts?.no_rate}<span class="chip b">عامل دون سعر ساعة <b class="num">{Math.max(noRate, +counts?.no_rate || 0)}</b></span>{/if}
    </div>
  </div>
  <div class="acts"><a class="btn pp-am" href="#payroll">فتح سجل الأجور وتصحيحها</a><button class="btn quiet" on:click={onRefresh}>↻ تحديث التقرير</button></div>
</section>

{#if shownW.length}
<section class="pp-map card">
  <div class="row between wrap"><div><h3>خريطة المشاكل</h3><div class="faint small">كل صف عامل وكل مربع يوم. اضغط على أي مربع ملوّن لترى المشكلة بالتفصيل.</div></div>
    <div class="legend"><span><i class="k ok"></i>سليم</span><span><i class="k r"></i>بصمة ناقصة</span><span><i class="k a"></i>مدة طويلة</span><span><i class="k none"></i>غياب أو راحة</span></div></div>
  <div class="mapwrap">
    <div class="grid-map" style="--n:{days.length}">
      <div class="hd"></div>
      <div class="dh" dir="ltr">{#each days as d}<span class:hot={shownW.some(w => BAD.includes(w.by[d]?.status))}>{dayNo(d)}</span>{/each}</div>
      <div class="ct"></div>
      {#each shownW as w}
        <div class="who"><span class="av" style="background:linear-gradient(160deg,{w.c1},{w.c2})">{w.ini}</span><span dir="auto" title={w.name}>{w.name}</span></div>
        <div class="cells" dir="ltr">
          {#each days as d}
            {@const st = w.by[d]?.status || 'none'}
            <button class="cell {cls(st)}" class:cur={cur?.w === w.id && cur?.d === d} title="{w.name} · {dm(d)} · {LBL[st]}" aria-label="{w.name} {dm(d)} {LBL[st]}" on:click={() => (sel = { w: w.id, d })}></button>
          {/each}
        </div>
        <div class="ct num" class:okc={w.bad === 0 && w.rate != null}>{w.bad || (w.rate == null ? '!' : '✓')}</div>
      {/each}
    </div>
    <aside class="detail">
      {#if curW}
        <div class="row between"><div><b>{curW.name}</b><div class="faint small num">{cur.d}</div></div><span class="st {cls(curSt)}">{LBL[curSt]}</span></div>
        <div class="kv"><div><small>دخول</small><b class="num">{curL?.in || '—'}</b></div><div><small>خروج</small><b class="num">{curL?.out || '—'}</b></div><div><small>المدة</small><b>{hrs(curL?.minutes)}</b></div><div><small>سعر الساعة</small><b>{curW.rate != null ? da(curW.rate / 100) : '—'}</b></div></div>
        <p class="note {cls(curSt)}">{NOTE[curSt]}</p>
        <a class="btn pp-am" href="#payroll" style="margin-top:auto">{BAD.includes(curSt) ? 'تصحيح في سجل الأجور' : 'فتح سجل الأجور'}</a>
      {/if}
    </aside>
  </div>
  {#if okWorkers > 0}<p class="faint small" style="margin:12px 0 0">{okWorkers} عمال آخرون بلا أي مشكلة في هذه الفترة.</p>{/if}
</section>
{/if}
{/if}

<style>
  .pp-banner { display: flex; align-items: center; gap: 22px; flex-wrap: wrap; padding: 22px 26px; margin: 12px 0; border-radius: 26px; border: 1px solid rgba(251,191,36,.42); background: linear-gradient(150deg, rgba(251,191,36,.18), rgba(255,255,255,.03) 60%); box-shadow: inset 0 1px 0 rgba(255,255,255,.12); }
  .ring { position: relative; width: 104px; height: 104px; flex: none; border-radius: 50%; background: conic-gradient(#FFD58A var(--p), rgba(0,0,0,.35) 0); }
  .ring .in { position: absolute; inset: 10px; border-radius: 50%; background: #1b1810; display: grid; place-content: center; text-align: center; }
  .ring b { font-size: 24px; color: #FFD58A; line-height: 1; } .ring small { font-size: 10.5px; color: var(--muted); margin-top: 3px; }
  .txt { flex: 1 1 340px; display: flex; flex-direction: column; gap: 8px; }
  .ttl { display: flex; align-items: center; gap: 10px; } .ttl h3 { margin: 0; font-size: 21px; }
  .tag { padding: 4px 12px; border-radius: 999px; font-size: 12px; font-weight: 700; color: #2A1B00; background: linear-gradient(180deg, #FFD58A, #E8A93A); }
  .txt p { margin: 0; line-height: 1.8; color: var(--muted); } .hi { color: #FFD58A; font-size: 1.15em; }
  .chips { display: flex; gap: 8px; flex-wrap: wrap; }
  .chip { display: inline-flex; align-items: center; gap: 7px; padding: 6px 12px; border-radius: 999px; font-size: 13px; font-weight: 600; }
  .chip.r { color: #FF9C9C; background: rgba(240,90,90,.12); box-shadow: inset 0 0 0 1px rgba(240,90,90,.32); }
  .chip.a { color: #FFD58A; background: rgba(251,191,36,.12); box-shadow: inset 0 0 0 1px rgba(251,191,36,.32); }
  .chip.b { color: #BFD9FF; background: rgba(91,157,249,.12); box-shadow: inset 0 0 0 1px rgba(91,157,249,.32); }
  .acts { display: flex; flex-direction: column; gap: 8px; }
  .pp-am { background: linear-gradient(180deg, #FFD58A, #E8A93A); color: #2A1B00; border: 0; font-weight: 700; text-align: center; }
  .pp-map { margin-top: 12px; padding: 22px 24px; border-radius: 26px; }
  .pp-map h3 { margin: 0; font-size: 20px; }
  .legend { display: flex; gap: 12px; flex-wrap: wrap; font-size: 12.5px; color: var(--muted); } .legend span { display: inline-flex; align-items: center; gap: 6px; }
  .k { width: 13px; height: 13px; border-radius: 4px; display: inline-block; } .k.ok { background: rgba(52,211,153,.35); } .k.r { background: #F05A5A; } .k.a { background: #E8A93A; } .k.none { background: rgba(255,255,255,.1); }
  .mapwrap { display: flex; gap: 18px; flex-wrap: wrap; margin-top: 16px; align-items: stretch; }
  .grid-map { flex: 2.2 1 620px; min-width: 0; display: grid; grid-template-columns: 168px minmax(0, 1fr) 36px; gap: 7px 10px; align-items: center; overflow-x: auto; }
  .dh { display: grid; grid-template-columns: repeat(var(--n), minmax(14px, 1fr)); gap: 4px; text-align: center; font-size: 10.5px; color: var(--faint); } .dh .hot { color: #FFD58A; font-weight: 700; }
  .cells { display: grid; grid-template-columns: repeat(var(--n), minmax(14px, 1fr)); gap: 4px; }
  .who { display: flex; align-items: center; gap: 8px; font-size: 13.5px; font-weight: 600; min-width: 0; } .who span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .av { width: 28px; height: 28px; border-radius: 10px; display: grid; place-items: center; font-size: 12.5px; font-weight: 700; color: #08130C; flex: none; }
  .ct { text-align: center; font-weight: 700; color: #FFD58A; font-size: 13.5px; } .ct.okc { color: #7EE2A8; }
  .cell { height: 34px; border: 0; border-radius: 9px; padding: 0; cursor: pointer; }
  .cell.ok { background: rgba(52,211,153,.30); box-shadow: inset 0 0 0 1px rgba(52,211,153,.18); }
  .cell.none { background: rgba(255,255,255,.05); box-shadow: inset 0 0 0 1px rgba(255,255,255,.08); }
  .cell.bad { box-shadow: 0 5px 12px -5px rgba(240,90,90,.8), inset 0 1px 0 rgba(255,255,255,.35); background: #F05A5A; }
  .cell.bad.long, .cell.bad.review { background: #E8A93A; box-shadow: 0 5px 12px -5px rgba(232,169,58,.8), inset 0 1px 0 rgba(255,255,255,.4); }
  .cell.bad.no_rate { background: #5B9DF9; }
  .cell.cur { outline: 2px solid #fff; outline-offset: 1px; }
  .detail { flex: 1 1 300px; border-radius: 22px; padding: 18px 20px; background: rgba(0,0,0,.28); box-shadow: inset 0 0 0 1px rgba(255,255,255,.08); display: flex; flex-direction: column; gap: 12px; }
  .st { padding: 5px 13px; border-radius: 999px; font-size: 12.5px; font-weight: 700; background: rgba(255,255,255,.1); }
  .st.bad { color: #FF9C9C; background: rgba(240,90,90,.15); } .st.bad.long, .st.bad.review { color: #FFD58A; background: rgba(251,191,36,.15); } .st.ok { color: #04140B; background: linear-gradient(180deg, #6FE3A0, #2FA463); }
  .kv { display: grid; grid-template-columns: 1fr 1fr; gap: 9px; } .kv > div { padding: 10px 12px; border-radius: 14px; background: rgba(255,255,255,.05); } .kv small { display: block; color: var(--faint); font-size: 12px; } .kv b { font-size: 17px; }
  .note { margin: 0; padding: 11px 13px; border-radius: 14px; line-height: 1.75; font-size: 13.5px; background: rgba(255,255,255,.05); }
  .note.bad { background: rgba(240,90,90,.10); } .note.bad.long, .note.bad.review { background: rgba(251,191,36,.10); } .note.ok { background: rgba(52,211,153,.10); }
</style>
