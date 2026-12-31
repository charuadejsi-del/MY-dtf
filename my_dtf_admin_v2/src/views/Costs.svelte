<script>
  import { countUp } from '../lib/motion.js';
  // Coûts et bénéfices : par mètre, par jour, par mois — mètres réels des commandes.
  import { sb, q, rpc, errMsg } from '../lib/sb.js';
  import { settings, workshopTick, liveTick, toast } from '../lib/store.js';
  import { da, m, num, pct, ltr, ymd } from '../lib/fmt.js';
  import { month, unit, simulate } from '../lib/costs.js';
  import Icon from '../components/Icon.svelte';
  import NexusCashbox from '../components/NexusCashbox.svelte';
  import NexusTreasury from '../components/NexusTreasury.svelte';
 import MachineFilmCosts from '../components/MachineFilmCosts.svelte';
 import MachineProfit from '../components/MachineProfit.svelte';
 import PayrollProblems from '../components/PayrollProblems.svelte';

  let tab = 'board', cs = null, rows = null, err = '', busy = false, form = null;
  const now = new Date();
  let ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  let dayIdx = null, payroll=null, payrollError='', problems=null, problemsError='', direct=null,directError='', seq=0;
  // Preserve the historical daily-wage reports before the hourly transition.
  const hourlyFrom = '2026-12';
  $: hourlyRequired = ym >= hourlyFrom;
  $: price = +($settings?.price_per_meter || 0);
  $: [Y, M] = ym.split('-').map(Number);
  $: ongoing = Y === now.getFullYear() && M === now.getMonth() + 1;

  async function load() {
    const id=++seq;payroll=null;payrollError='';problems=null;problemsError='';direct=null;directError='';rows=null;err='';
    const [year,monthNumber]=ym.split('-').map(Number);
    const from = new Date(year, monthNumber - 1, 1), last = new Date(year, monthNumber, 0);
    const to = year===now.getFullYear()&&monthNumber===now.getMonth()+1 ? now : last;
    try {
      const [config,days] = await Promise.all([
        q(sb.from('dtf_cost_settings').select('*').limit(1).maybeSingle()),
        rpc('dtf_cost_days2',{p_from:ymd(from),p_to:ymd(to)})
      ]);
      if(id!==seq)return;
      cs=config;
      // Mois entamé avant la date de début : on ne garde que la partie comptée. Mois entièrement avant : voir beforeStart.
      const sd=cs.start_date,part=sd&&sd>ymd(from)&&sd<=ymd(to),pFrom=part?sd:ymd(from);
      rows=part?days.filter(r=>r.day>=sd):days;
      try{const d=await rpc('dtf_treasury_expense_days',{p_from:ymd(from),p_to:ymd(to)});if(id===seq)direct=Object.fromEntries(d.map(x=>[x.day,Number(x.amount)/100]));}catch(e){if(id===seq)directError=errMsg(e);}
      if(!form)form=JSON.parse(JSON.stringify(cs));
      if(dayIdx===null||dayIdx>=rows.length)dayIdx=rows.length-1;
      try{const v=await rpc('dtf_payroll_cost_report',{p_from:pFrom,p_to:ymd(to)});if(id===seq)payroll=v;}catch(e){if(id===seq)payrollError=errMsg(e);}
      if(ym>=hourlyFrom){try{const v=await rpc('dtf_payroll_problems',{p_from:pFrom,p_to:ymd(to)});if(id===seq)problems=v;}catch(e){if(id===seq)problemsError=errMsg(e);}}
    } catch(e){if(id===seq)err=errMsg(e);}
  }
  $: ym, $workshopTick, load();

  // Le rapport s'affiche toujours : les jours à vérifier comptent 0 (estimation du manque affichée à part).
  $: hourly=hourlyRequired&&(payroll||payrollError)?(payroll?Object.fromEntries(payroll.days.map(d=>[d.day,+d.amount/100])):{}):null;
  $: payrollWait=hourlyRequired&&!payroll&&!payrollError;
  $: payrollIncomplete=hourlyRequired&&!!(payrollError||(payroll&&(+payroll.pending>0||+payroll.workers_without_rate>0||!(+payroll.entries>0))));
  $: missing=payroll&&+payroll.pending>0?Math.round(+payroll.pending*(+payroll.gross/100)/Math.max(1,(+payroll.entries)-(+payroll.pending))):0;
  const OKS=['ok','closed'];
  $: badCount=(()=>{const o={};for(const w of problems?.workers||[])for(const l of w.lines||[])if(!OKS.includes(l.status))o[l.day]=(o[l.day]||0)+1;return o;})();
  $: mergedRows=rows?[...rows,...[...new Set([...Object.keys(hourly||{}),...Object.keys(direct||{})])].filter(d=>!rows.some(r=>r.day===d)).map(day=>({day,meters:0,waste_m:0,revenue:0,value:0,orders:0}))].sort((a,b)=>a.day.localeCompare(b.day)):rows;
  $: R = cs && mergedRows ? month(mergedRows, cs, price, ongoing,hourly,direct||{}) : null;
  $: beforeStart = !!(cs?.start_date && rows?.length && rows[rows.length-1].day < cs.start_date);
  $: startLabel = cs?.start_date ? cs.start_date.split('-').reverse().join('/') : '';
  $: ref = R ? (R.projection || R.actual) : null;          // base « par mètre » (mois complet / projection)
  $: D = R && dayIdx !== null ? R.days[dayIdx] : null;
  const DC=[['film','الفيلم','#6FE3A0'],['ink','الحبر','#8DB8FF'],['powder','البودرة','#C4B5FD'],['wages','الأجور','#FFD58A'],['fixed','المصاريف الثابتة','#F472B6'],['direct','المصاريف المباشرة','#5EEAD4'],['wasteCost','الهدر','#FF9C9C']];
  $: donut = R ? (()=>{const items=DC.map(([k,t,c])=>({t,c,v:Math.max(0,+R.actual[k]||0)})).filter(x=>x.v>0);const tot=items.reduce((a,x)=>a+x.v,0)||1;let acc=0;const stops=items.map(x=>{const a0=acc/tot*360;acc+=x.v;return x.c+' '+a0.toFixed(1)+'deg '+(acc/tot*360).toFixed(1)+'deg';});return {items:items.map(x=>({...x,p:Math.round(x.v/tot*100)})),tot,conic:stops.join(', ')||'rgba(255,255,255,.1) 0deg 360deg'};})() : null;
  $: cum = R ? (()=>{let a=0;const pts=R.days.map(d=>(a+=d.profit));const mn=Math.min(0,...pts),mx=Math.max(1,...pts),n=Math.max(1,pts.length-1);const xy=pts.map((v,i)=>[i/n*100,92-((v-mn)/(mx-mn))*72]);const f=p=>p[0].toFixed(2)+'% '+p[1].toFixed(2)+'%';return {area:xy.map(f).join(', ')+', 100% 100%, 0% 100%',line:xy.map(f).join(', ')+', '+xy.slice().reverse().map(p=>p[0].toFixed(2)+'% '+(p[1]+1.8).toFixed(2)+'%').join(', ')};})() : null;
  $: maxAbs = R ? Math.max(1, ...R.days.map(d => Math.abs(d.profit))) : 1;
  $: U = form ? unit(form) : null;
  $: preview = form && price ? simulate(form, price, 50) : null;

  const LINES = [['film', 'الفيلم'], ['ink', 'الحبر'], ['powder', 'البودرة'], ['wages', 'الأجور'], ['fixed', 'المصاريف الثابتة'], ['direct','المصاريف المباشرة'], ['wasteCost', 'الهدر']];
  const v = (x, k) => x?.per?.[k === 'wasteCost' ? 'waste' : k];
  const mnames = ['جانفي', 'فيفري', 'مارس', 'أفريل', 'ماي', 'جوان', 'جويلية', 'أوت', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  $: months = [...Array(12)].map((_, i) => { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); return { v: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, t: `${mnames[d.getMonth()]} ${d.getFullYear()}` }; });

  async function save() {
    busy = true; err = '';
    try {
      const f = { ...form }; delete f.id; f.updated_at = new Date().toISOString();
      ['roll_price', 'roll_length_m', 'ink_price_l', 'ink_ml_per_m', 'powder_price_kg', 'powder_g_per_m', 'work_days'].forEach(k => (f[k] = +String(f[k]).replace(',', '.')));
      const clean = w => ({ name: w.name.trim(), amount: +w.amount || 0, ...(w.from ? { from: w.from } : {}) });
      f.wages = cs?.wages || []; // Historical wages remain read-only.
      f.fixed_costs = f.fixed_costs.filter(w => w.name?.trim()).map(clean);
      f.start_date = f.start_date || null;
      if (!(f.roll_length_m > 0) || !(f.work_days >= 1 && f.work_days <= 31)) throw new Error('طول الرولو وأيام العمل يجب أن تكون أكبر من صفر');
      await q(sb.from('dtf_cost_settings').update(f).eq('id', 1));
      toast('حُفظت الإعدادات'); form = null; liveTick.update(n => n + 1); tab = 'board';
    } catch (e) { err = errMsg(e); }
    busy = false;
  }
  $: mlabel = months.find(x => x.v === ym)?.t || ym;
  function csv() {
    const head = ['اليوم', 'الأمتار', 'الفيلم', 'الحبر', 'البودرة', 'الأجور', 'المصاريف الثابتة','المصاريف المباشرة', 'الهدر', 'التكاليف', 'المداخيل', 'المفوتر', 'الربح'];
    const r2 = x => (x == null ? '' : Math.round(+x * 100) / 100);
    const lines = [head, ...R.days.filter(d => d.on).map(d => [d.day, r2(d.meters), r2(d.film), r2(d.ink), r2(d.powder), r2(d.wages), r2(d.fixed),r2(d.direct), r2(d.wasteCost), r2(d.cost), r2(d.revenue), r2(d.revenueReal), r2(d.profit)])];
    const blob = new Blob(['\ufeff' + lines.map(l => l.join(';')).join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `mydtf-couts-${ym}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  const num2 = x => (x == null ? '—' : da(x));
  const dname = d => { const x = new Date(d + 'T12:00:00'); return ltr(String(x.getDate())); };
</script>

<div class="utabs">
  <button class:on={tab === 'board'} on:click={() => (tab = 'board')}><Icon name="chart" size={19} />الإحصائيات</button>
  <button class:on={tab==='economics'} on:click={()=>tab='economics'}><Icon name="chart" size={19}/>ربحية كل آلة</button><button class:on={tab==='machinecost'} on:click={()=>tab='machinecost'}><Icon name="machine" size={19}/>تكلفة الفيلم حسب الآلة</button>
  <button class:on={tab === 'treasury'} on:click={()=>tab='treasury'}><Icon name="wallet" size={19}/>الخزنات الثلاث</button>
  <button class:on={tab === 'cashbox'} on:click={()=>(tab='cashbox')}><Icon name="wallet" size={19}/>السجل القديم</button>
  <button class:on={tab === 'set'} disabled={!cs} on:click={() => { form = JSON.parse(JSON.stringify(cs)); tab = 'set'; }}><Icon name="settings" size={19} />الإعدادات</button>
</div>
{#if err}<div class="notice bad small" style="margin-bottom:12px">{err}</div>{/if}

{#if tab==='economics'}<MachineProfit/>
{:else if tab==='machinecost'}<MachineFilmCosts/>
{:else if tab === 'treasury'}<NexusTreasury/>
{:else if tab === 'cashbox'}<div class="notice small">السجل السابق لا يمثل رصيد الخزنات الثلاث بعد تفعيلها. استخدم قسم الخزنات للسيولة الحالية.</div><NexusCashbox/>
{:else if !R}<div class="spinner"></div>
{:else if tab === 'board' && direct===null}<div class="card"><h3>تقرير المصاريف المباشرة</h3><p>{directError||'جارٍ التحقق من حركات الخزينة...'}</p><button class="btn quiet" on:click={load}>إعادة المحاولة</button></div>
{:else if tab === 'board' && payrollWait}<div class="spinner"></div>
{:else if tab === 'board'}
  <div class="row between wrap" style="margin-bottom:6px">
    <div class="seg">
      <button class:on={ym === months[0].v} on:click={() => (ym = months[0].v)}>هذا الشهر</button>
      <button class:on={ym === months[1].v} on:click={() => (ym = months[1].v)}>الشهر الماضي</button>
      <select class="msel" class:on={ym !== months[0].v && ym !== months[1].v} bind:value={ym}>{#each months as x}<option value={x.v}>{x.t}</option>{/each}</select>
    </div>
    {#if !beforeStart}<button class="btn ghost sm" on:click={csv}><Icon name="download" size={16} />تصدير CSV</button>{/if}
  </div>
  {#if beforeStart}
    <div class="card pf-start"><span class="ic"><Icon name="calendar" size={26} /></span><div><h3>حساب الأرباح يبدأ من <span dir="ltr">{startLabel}</span></h3><p class="muted small">{mlabel} قبل تاريخ البداية، لذلك لا يُحسب له ربح ولا خسارة. الحضور والأجور والتسبيقات محفوظة كما هي في سجل الأجور.</p></div><div class="row wrap"><a class="btn ghost sm" href="#payroll">سجل الأجور</a><button class="btn quiet sm" on:click={() => { form = JSON.parse(JSON.stringify(cs)); tab = 'set'; }}>تغيير التاريخ</button></div></div>
  {:else}
  <div class="faint tiny" style="margin-bottom:6px">من {R.days[0]?.day || '—'} إلى {R.days[R.days.length - 1]?.day || '—'}</div>
  {/if}

  {#if payrollError}<div class="notice bad small" style="margin:10px 0">تعذّر تحميل تقرير الأجور ({payrollError}). الأجور معروضة بصفر مؤقتاً، فالربح أعلى من الحقيقي. <button class="btn quiet sm" on:click={load}>إعادة المحاولة</button></div>{/if}
  {#if hourlyRequired}<PayrollProblems {problems} error={problemsError} {payroll} days={(beforeStart ? rows : R.days).map(d => d.day)} {missing} counted={!beforeStart} onRefresh={load} />{/if}

  {#if !beforeStart}
  <div class="top2 pf" style="margin-top:14px">
    <div class="hero-g pf-hero">
      <div class="tags"><span class="tag">{ongoing ? 'هذا الشهر — حتى اليوم' : mlabel}</span>{#if payrollIncomplete}<span class="tag warn">تقديري · الأجور ناقصة</span>{/if}</div>
      <div class="lbl" style="margin-top:10px">الربح الصافي</div>
      <div class="big num" class:neg={R.actual.profit < 0} use:countUp={{ value: R.actual.profit, format: da }}></div>
      <div class="mini">
        {#if payrollIncomplete && missing > 0}<span class="amb">بعد الأجور الناقصة ≈ <b class="num">{da(R.actual.profit - missing)}</b></span>{/if}
        <span><Icon name="roll" size={15} />{m(R.actual.meters, 1)}</span>
        <span><Icon name="calendar" size={15} />{num(R.worked)} يوم عمل</span>
        <span><Icon name="wallet" size={15} />مداخيل {da(R.actual.revenue)}</span>
        {#if R.projection}<span><Icon name="trend" size={15} />التوقّع {da(R.projection.profit)}</span>{/if}
      </div>
      {#if cum}<div class="spark" aria-hidden="true"><i class="a" style="clip-path:polygon({cum.area})"></i><i class="l" style="clip-path:polygon({cum.line})"></i><small>الربح التراكمي خلال الفترة</small></div>{/if}
    </div>
    <div class="col">
      <div class="card pf-donut">
        <div class="ring2" style="background:conic-gradient({donut.conic})"><div class="hole"><b class="num">{Math.round(donut.tot / 1000)}</b><small>ألف دج تكاليف</small></div></div>
        <div class="lg"><h3>أين تذهب التكاليف؟</h3>{#each donut.items as g}<div class="lr"><i style="background:{g.c}"></i><span>{g.t}</span><b class="num">{da(g.v)}</b><em class="num">{g.p}%</em></div>{/each}</div>
      </div>
      <div class="tiles">
        <div class="tile k-green"><span class="ic"><Icon name="wallet" size={19} /></span><b class="v">{num2(ref.per.profit)}</b><span class="l">الربح للمتر</span></div>
        <div class="tile k-amber"><span class="ic"><Icon name="coins" size={19} /></span><b class="v">{num2(ref.per.cost)}</b><span class="l">التكلفة للمتر</span><span class="s">البيع {da(price)}</span></div>
        <div class="tile k-blue"><span class="ic"><Icon name="trend" size={19} /></span><b class="v">{ref.margin == null ? '—' : pct(ref.margin * 100)}</b><span class="l">الهامش</span></div>
        <div class="tile k-red"><span class="ic"><Icon name="scissors" size={19} /></span><b class="v">{m(R.actual.waste || 0, 1)}</b><span class="l">الهدر</span><span class="s">{da(R.actual.wasteCost || 0)}</span></div>
      </div>
    </div>
  </div>
  {#if !R.worked}<div class="notice warn small" style="margin-top:12px">لا توجد أمتار مطبوعة في هذا الشهر بعد. الأرقام تظهر عندما تبدأ الطباعة.</div>{/if}

  <div class="top2 pf" style="margin-top:14px">
    <div class="card" style="margin:0"><div class="row between wrap"><h3>الأجور الفعلية · NEXUS PAYROLL</h3><a class="btn quiet sm" href="#payroll">سجل الأجور</a></div>{#if payroll}<div class="grid g2" style="margin-top:10px"><div class="tile k-green"><span class="l">الأجر المحتسب</span><b class="v">{da(payroll.gross/100)}</b></div>{#if missing>0}<div class="tile k-amber"><span class="l">أجر ناقص تقديري</span><b class="v">+{da(missing)}</b></div>{/if}<div class="tile"><span class="l">التسبيقات المسجلة</span><b class="v">{da(payroll.advances/100)}</b></div><div class="tile k-blue"><span class="l">الدفعات المسجلة</span><b class="v">{da(payroll.payments/100)}</b></div></div><p class="tiny muted" style="margin-top:8px">الخروج النقدي للأجور {da((Number(payroll.cash_advances||0)+Number(payroll.cash_payments||0))/100)}. {#if payroll.unknown_advances>0}تسبيقات دون طريقة دفع محددة: {da(payroll.unknown_advances/100)}. {/if}{hourlyRequired?'التسبيقات والتسديدات ليست تكلفة إضافية فوق الأجر.':'تقرير تاريخي قبل اعتماد الأجور بالساعة؛ السجلات القديمة محفوظة.'}</p>{:else}<p class="muted small">{payrollError||'جارٍ تحميل تقرير الأجور'}</p>{/if}</div>
    <div class="card" style="margin:0"><div class="section-title"><div>المداخيل والتكاليف<span class="sub">مجموع الشهر {ongoing ? '(حتى اليوم)' : ''}</span></div></div>
      <div class="grid g2">
        <div class="tint k-green"><Icon name="wallet" size={22} /><div><b class="v">{da(R.actual.revenue)}</b><div class="l">المداخيل (الأمتار × السعر)</div></div></div>
        <div class="tint k-blue"><Icon name="file" size={22} /><div><b class="v">{da(R.actual.revenueReal)}</b><div class="l">المفوتر فعلاً للزبائن</div></div></div>
        <div class="tint k-red"><Icon name="trend" size={22} /><div><b class="v">{da(R.actual.cost)}</b><div class="l">مجموع التكاليف</div></div></div>
        <div class="tint k-teal"><Icon name="team" size={22} /><div><b class="v">{da((R.actual.wages || 0) + (R.actual.fixed || 0))}</b><div class="l">الأجور + المصاريف الثابتة</div></div></div>
      </div>
    </div>
  </div>

  <div class="top2 pf pf-day" style="margin-top:14px">
    <div class="card" style="margin:0">
      <div class="section-title"><div>الربح اليومي<span class="sub">اضغط على يوم لرؤية تفاصيله{#if problems} · النقطة الصفراء = أجور ناقصة في ذلك اليوم{/if}</span></div></div>
      <div class="chart" dir="ltr">
        {#each R.days as d, i}
          <button class="col" class:sel={i === dayIdx} class:off={!d.on} on:click={() => (dayIdx = i)} title={Math.round(d.profit)}>
            <div class="up">{#if d.profit > 0}<i class="pos" style="height:{(d.profit / maxAbs) * 100}%"></i>{/if}</div>
            <div class="dn">{#if d.profit < 0}<i class="neg" style="height:{(-d.profit / maxAbs) * 100}%"></i>{/if}</div>
            <span class="dot" class:on={badCount[d.day]}></span>
            <small>{dname(d.day)}</small>
          </button>
        {/each}
      </div>
    </div>
    {#if D}
    <div class="card dcard" style="margin:0">
      <div class="row between"><h3>يوم {dname(D.day)}</h3><span class="st2" class:warn={badCount[D.day]}>{!D.on ? 'لا عمل' : badCount[D.day] ? 'أجور ناقصة' : 'مكتمل'}</span></div>
      <div class="dp"><span class="faint small">ربح اليوم</span><b class="num" class:red={D.profit < 0}>{D.on ? da(D.profit) : '—'}</b></div>
      <div class="dl"><span>الأمتار المطبوعة</span><b>{m(D.meters || 0)}</b></div>
      <div class="dl"><span>المداخيل</span><b>{D.on ? da(D.revenue) : '—'}</b></div>
      <div class="dl"><span>الأجور</span><b>{D.on ? da(D.wages) : '—'}</b></div>
      {#if badCount[D.day]}<p class="notice warn small" style="margin:6px 0 0">{badCount[D.day]} {badCount[D.day] === 1 ? 'عامل بلا' : 'عمال بلا'} أجر محتسب في هذا اليوم. ابحث عنهم في خريطة المشاكل أعلاه.</p>{/if}
    </div>
    {/if}
  </div>

  <div class="card table-wrap" style="margin-top:14px">
    <div class="section-title">التفصيل</div>
    <table class="bd"><tbody>
      <tr><th></th><th>للمتر{R.projection ? ' (حسب التوقّع)' : ''}</th><th>اليوم {D ? dname(D.day) : ''}</th><th>الشهر {ongoing ? '(حتى اليوم)' : ''}</th></tr>
      <tr class="sub"><td>الأمتار المطبوعة</td><td>—</td><td>{m(D?.meters || 0)}</td><td>{m(R.actual.meters)}</td></tr>
      {#each LINES as [k, t]}{#if k !== 'wasteCost' || cs.waste_in_profit}
        <tr><td>{t}{#if k === 'wages' && payrollIncomplete} <span class="inc">ناقصة</span>{/if}</td><td>{num2(v(ref, k))}</td><td>{D?.on ? da(D[k]) : '—'}</td><td>{da(R.actual[k])}</td></tr>
      {/if}{/each}
      <tr class="tot"><td>مجموع التكاليف</td><td>{num2(ref.per.cost)}</td><td>{D?.on ? da(D.cost) : '—'}</td><td>{da(R.actual.cost)}</td></tr>
      <tr><td>المداخيل (أمتار × سعر كل طلبية)</td><td>{da(price)}</td><td>{D?.on ? da(D.revenue) : '—'}</td><td>{da(R.actual.revenue)}</td></tr>
      <tr class="faint"><td>المبالغ المفوترة فعلاً للزبائن</td><td>—</td><td>{D?.on ? da(D.revenueReal) : '—'}</td><td>{da(R.actual.revenueReal)}</td></tr>
      <tr class="tot"><td>الربح الصافي</td><td class:red={ref.per.profit < 0}>{num2(ref.per.profit)}</td><td class:red={D?.profit < 0}>{D?.on ? da(D.profit) : '—'}</td><td class:red={R.actual.profit < 0}>{da(R.actual.profit)}</td></tr>
      <tr><td>الهامش</td><td>{ref.margin == null ? '—' : pct(ref.margin * 100)}</td><td>{D?.on && D.margin != null ? pct(D.margin * 100) : '—'}</td><td>{R.actual.margin == null ? '—' : pct(R.actual.margin * 100)}</td></tr>
    </tbody></table>
    <p class="faint tiny" style="margin-top:10px">المصاريف الثابتة: في عمود الشهر بقدر الأيام التي كانت فيها سارية{cs.start_date ? ` (منذ ${cs.start_date})` : ''}، و1/{num(cs.work_days)} منها في كل يوم عمل. {hourly?'الأجور الفعلية من الحضور المصحح والكشوف المحفوظة، والأيام التي تحتاج مراجعة تُحتسب بصفر.':'الأجور التقديرية تُحسب في أيام الطباعة، ابتداءً من تاريخ كل عامل.'}</p>
  </div>
  {/if}

{:else if form}
  <div class="grid g2 stack">
    <div class="card">
      <div class="section-title">بداية الحساب</div>
      <label for="sd">تاريخ بداية عمل الورشة — لا يُحسب شيء قبله</label><input id="sd" type="date" bind:value={form.start_date} />
      <p class="faint tiny" style="margin-top:6px">بجانب كل أجرة وكل مصروف تاريخ «يبدأ من» خاص به: يُحسب المصروف الشهري بقدر أيامه في الشهر الأول، والأجرة من يوم بدايتها.</p>
      <div class="section-title" style="margin-top:16px">المواد</div>
      <div class="grid g2">
        <div><label>ثمن رول الفيلم (دج)</label><input dir="ltr" inputmode="decimal" bind:value={form.roll_price} /></div>
        <div><label>طول الرول (م)</label><input dir="ltr" inputmode="decimal" bind:value={form.roll_length_m} /></div>
        <div><label>ثمن لتر الحبر (دج)</label><input dir="ltr" inputmode="decimal" bind:value={form.ink_price_l} /></div>
        <div><label>استهلاك الحبر للمتر (مل)</label><input dir="ltr" inputmode="decimal" bind:value={form.ink_ml_per_m} /></div>
        <div><label>ثمن كيلو البودرة (دج)</label><input dir="ltr" inputmode="decimal" bind:value={form.powder_price_kg} /></div>
        <div><label>استهلاك البودرة للمتر (غ)</label><input dir="ltr" inputmode="decimal" bind:value={form.powder_g_per_m} /></div>
        <div><label>أيام العمل في الشهر</label><input dir="ltr" inputmode="numeric" bind:value={form.work_days} /></div>
        <div><label>سعر البيع للمتر</label><div class="ro">{da(price)} <a href="#settings" class="tiny">تعديل في الإعدادات</a></div></div>
      </div>
      <label class="row" style="gap:8px;margin-top:14px"><input type="checkbox" style="width:auto" bind:checked={form.waste_in_profit} /> خصم تكلفة الهدر من الربح</label>
    </div>
    <div class="col">
      <div class="card"><h3>الأجور بالساعة</h3><p class="muted small">تعديل سعر ساعة العامل من سجل الأجور. الأجور اليومية القديمة محفوظة للتقارير التاريخية فقط.</p><a class="btn quiet" href="#payroll">إدارة أجور العمال</a></div>
      {#each [['fixed_costs', 'المصاريف الشهرية']] as [k, t]}
        <div class="card">
          <div class="section-title">{t}<span class="end num small muted">{da(form[k].reduce((s, x) => s + (+x.amount || 0), 0))}</span></div>
          {#each form[k] as w, i}
            <div class="row" style="margin-bottom:8px"><input class="grow" bind:value={w.name} /><input style="width:110px" dir="ltr" inputmode="numeric" bind:value={w.amount} />
              <input type="date" style="width:150px" title="يبدأ من (فارغ = منذ البداية)" bind:value={w.from} />
              <button class="btn quiet sm" aria-label="حذف" on:click={() => { form[k].splice(i, 1); form = form; }}><Icon name="x" size={16} /></button></div>
          {/each}
          <button class="btn ghost sm" on:click={() => { form[k] = [...form[k], { name: '', amount: 0 }]; }}><Icon name="plus" size={16} />إضافة</button>
        </div>
      {/each}
    </div>
  </div>
  {#if U && preview && !hourlyRequired}
    <div class="card accent" style="margin-top:12px">
      <div class="section-title">النتيجة بهذه الأرقام (مثال: 50 م في اليوم)</div>
      <div class="grid g4">
        <div class="pv"><span class="faint tiny">الفيلم / الحبر / البودرة</span><b class="num">{U.film.toFixed(1)} / {U.ink.toFixed(1)} / {U.powder.toFixed(1)}</b></div>
        <div class="pv"><span class="faint tiny">التكلفة للمتر</span><b>{da(preview.per.cost)}</b></div>
        <div class="pv"><span class="faint tiny">الربح للمتر · الهامش</span><b class="green">{da(preview.per.profit)} · {pct(preview.margin * 100)}</b></div>
        <div class="pv"><span class="faint tiny">الربح الشهري</span><b class="accent">{da(preview.profit)}</b></div>
      </div>
    </div>
  {/if}
  <div class="row" style="margin-top:14px"><button class="btn lg" disabled={busy} on:click={save}>حفظ</button><button class="btn quiet lg" on:click={() => (tab = 'board')}>إلغاء</button></div>
{/if}

<style>
  .pf-start { display: flex; align-items: center; gap: 18px; flex-wrap: wrap; margin: 12px 0 0; padding: 22px 24px; border-radius: 26px; }
  .pf-start > div:nth-child(2) { flex: 1 1 280px; } .pf-start h3 { margin: 0 0 6px; font-size: 20px; } .pf-start p { margin: 0; }
  .pf-start .ic { display: grid; place-items: center; width: 54px; height: 54px; border-radius: 18px; color: var(--accent); background: rgba(111,227,160,.12); }
  .pf-hero { position: relative; overflow: hidden; padding-bottom: 96px; }
  .pf-hero .tags { display: flex; gap: 8px; flex-wrap: wrap; }
  .pf-hero .tag.warn { color: #2A1B00; background: linear-gradient(180deg, #FFD58A, #E8A93A); font-weight: 700; }
  .pf-hero .mini .amb { color: #FFD58A; }
  .pf-hero .spark { position: absolute; inset: auto 0 0 0; height: 110px; pointer-events: none; }
  .pf-hero .spark i { position: absolute; inset: 0; }
  .pf-hero .spark .a { background: linear-gradient(180deg, rgba(111,227,160,.5), rgba(111,227,160,0)); }
  .pf-hero .spark .l { background: #C9F7DC; }
  .pf-hero .spark small { position: absolute; inset-inline: 18px; bottom: 6px; font-size: 11px; color: var(--faint); }
  .pf .col { display: flex; flex-direction: column; gap: 12px; }
  .pf-donut { display: flex; align-items: center; gap: 22px; margin: 0; }
  .ring2 { position: relative; width: 132px; height: 132px; flex: none; border-radius: 50%; }
  .ring2 .hole { position: absolute; inset: 22px; border-radius: 50%; background: var(--bg, #0f1a14); display: grid; place-content: center; text-align: center; box-shadow: inset 0 0 0 1px rgba(255,255,255,.08); }
  .ring2 .hole b { font-size: 20px; } .ring2 .hole small { font-size: 10px; color: var(--faint); }
  .lg { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 7px; } .lg h3 { margin: 0 0 2px; font-size: 16px; }
  .lr { display: flex; align-items: center; gap: 9px; font-size: 13px; } .lr i { width: 11px; height: 11px; border-radius: 4px; flex: none; } .lr span { flex: 1; color: var(--muted); } .lr em { font-style: normal; width: 36px; text-align: left; color: var(--faint); font-size: 11.5px; }
  .dot { width: 7px; height: 7px; border-radius: 50%; margin-top: 3px; background: transparent; } .dot.on { background: #FFD58A; }
  .dcard { display: flex; flex-direction: column; gap: 10px; }
  .dcard h3 { margin: 0; } .st2 { padding: 4px 12px; border-radius: 999px; font-size: 12.5px; font-weight: 700; background: rgba(52,211,153,.18); color: #7EE2A8; } .st2.warn { background: linear-gradient(180deg, #FFD58A, #E8A93A); color: #2A1B00; }
  .dp { padding: 14px 16px; border-radius: 18px; background: rgba(0,0,0,.25); } .dp b { display: block; font-size: 30px; } .dp b.red { color: #FFB4B4; }
  .dl { display: flex; justify-content: space-between; padding: 9px 2px; border-top: 1px solid var(--line2); font-size: 14px; } .dl span { color: var(--muted); }
  .inc { font-size: 11px; padding: 1px 8px; border-radius: 999px; color: #2A1B00; background: #FFD58A; font-weight: 700; }
  .pf-day { grid-template-columns: 2fr 1fr; }
  @media (max-width: 1100px) { .pf-day { grid-template-columns: 1fr; } .pf-donut { flex-direction: column; align-items: stretch; } }
  .top2 { display: grid; grid-template-columns: 1.15fr 1fr; gap: 12px; }
  .tiles { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .hero-g { display: flex; flex-direction: column; justify-content: center; min-height: 190px; }
  .hero-g .big.neg { color: #FFB4B4; background: none; border-radius: 0; }
  .msel { width: auto; border-radius: 999px; padding: 6px 14px; font-size: 13.5px; background: var(--card); border-color: var(--line2); }
  .msel.on { border-color: var(--accent); color: var(--accent2); }
  @media (max-width: 1100px) { .top2 { grid-template-columns: 1fr; } }
  .chart { display: flex; gap: 3px; height: 220px; align-items: stretch; }
  .chart .col { flex: 1; min-width: 8px; display: flex; flex-direction: column; align-items: center; border-radius: 6px; padding: 2px 0; gap: 0; }
  .chart .col.sel { background: var(--accent-soft); }
  .up, .dn { flex: 1; width: 100%; max-width: 22px; display: flex; }
  .up { align-items: flex-end; border-bottom: 1px solid var(--line2); } .dn { align-items: flex-start; }
  .up i, .dn i { display: block; width: 100%; }
  .pos { background: linear-gradient(180deg, var(--chart2), #7C6CF055); border-radius: 5px 5px 0 0; }
  .neg { background: linear-gradient(0deg, #F87171, #F8717166); border-radius: 0 0 5px 5px; }
  .col.off small { opacity: .4; }
  .chart small { font-size: 10px; color: var(--faint); margin-top: 2px; }
  .bd td:not(:first-child), .bd th:not(:first-child) { text-align: left; }
  .bd .tot td { font-weight: 700; border-top: 2px solid var(--line2); }
  .bd .sub td { color: var(--muted); }
  .ro { padding: 11px 0; }
  .pv { display: flex; flex-direction: column; gap: 4px; } .pv b { font-size: 17px; }
</style>
