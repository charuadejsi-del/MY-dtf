<script>
  // Grande vue de l'impression en cours, à la place de la table lumineuse. Les actions restent celles de Printer.svelte.
  import { svcName } from '../lib/store.js';
  import { m, dur } from '../lib/fmt.js';
  import { piecesOut, LIVE_LABEL } from '../lib/liveFilm.js';
  import Icon from './Icon.svelte';
  import StationReel from './StationReel.svelte';
  export let job, film = null, files = {}, dark = false, note = '', act = null, busy = false, off = false, now = Date.now();
  export let main, details, waste;
  $: o = job.order; $: pr = o?.production?.enabled ? o.production : null;
  $: left = pr && +pr.remaining_m > .02 ? +pr.remaining_m : 0;
  $: sec = job.at ? Math.max(0, Math.round((now - Date.parse(job.at)) / 1000)) : null;
  $: ago = sec == null ? '—' : 'منذ ' + (sec < 60 ? sec + ' ث' : dur(sec / 60));
  $: cnt = piecesOut(film, job.pct);
  $: msg = { paused: ['الآلة متوقفة مؤقتاً', 'توقفت الصورة هنا، وتكمل وحدها عندما ترجع الآلة للطباعة.'], lost: ['لا تصل قراءة من الآلة', 'هذا آخر مكان معروف. تأكد أن PrintExp مفتوح على حاسوب الآلة.'], stopped: ['توقفت قبل النهاية', 'الآلة لا تطبع الآن. راجع PrintExp، ثم أكمل أو سجّل الهدر.'], done: [left ? 'اكتمل هذا الملف' : 'اكتملت الطباعة', left ? 'يبقى من الطلبية ' + m(left) + '.' : job.printed != null ? 'طُبع ' + m(job.printed) + (job.planned ? ' من ' + m(job.planned) : '') + '.' : 'راجع الفيلم ثم أكّد الانتهاء.'] }[job.state];
  $: c = { paused: 'a', lost: 'n', stopped: 'a', preparing: 'a' }[job.state] || 'g';
</script>
<header><div><h2>{#if job.code}<bdi>MD {job.code}</bdi>{:else}<bdi class="fn" dir="ltr">{job.job}</bdi>{/if}<em class={c}><i class:beat={job.state === 'printing'}></i>{LIVE_LABEL[job.state]}</em></h2>
    <p>{#if o}<bdi>{o.trusted ? '⭐ ' : ''}{o.client_name || '—'}</bdi> · {svcName(o.service_id || 'dtf')}{o.order_type === 'products' && +o.press_qty_total > 0 ? ` · ثم الضغط، ${o.press_qty_total} قطعة` : ''}{:else}{job.lost ? 'هذا الملف غير مربوط بأي طلبية' : 'نتعرّف على الملف…'}{/if}</p></div>
  <strong dir="ltr">{job.pct == null ? '—' : Math.floor(job.pct)}{#if job.pct != null}<small>%</small>{/if}</strong></header>
<div class="st"><StationReel {film} {files} {dark} pct={job.pct} planned={job.planned} run={job.state === 'printing'} key={(o?.id || '') + job.job}/>
  {#if msg}<div class="ov {c}" role="status"><b>{msg[0]}</b><span>{msg[1]}</span></div>{/if}</div>
{#if note}<p class="nt">{note}</p>{/if}
<dl><div><dt>المطبوع</dt><dd>{job.printed == null ? '—' : m(job.printed)}{#if job.planned}{' '}<small>من {m(job.planned)}</small>{/if}</dd></div>
  <div><dt>الباقي تقريباً</dt><dd>{job.state === 'done' ? 'انتهت' : job.remaining != null ? dur(job.remaining / 60) : '—'}</dd></div>
  {#if cnt && cnt.all > 1}<div><dt>القطع المطبوعة</dt><dd dir="ltr">{cnt.out} / {cnt.all}</dd></div>{:else}<div><dt>السرعة</dt><dd>{job.speed > 0 ? job.speed.toFixed(1) + ' م/سا' : '—'}</dd></div>{/if}
  <div><dt>آخر قراءة</dt><dd>{ago}</dd></div></dl>
<div class="ac">{#if act}<button class="go" class:hot={job.state === 'done'} disabled={busy || off || act.off} on:click={main}><Icon name={act.kind === 'finish' ? 'check' : 'play'} size={22}/>{act.kind === 'finish' ? (o.order_type === 'products' && +o.press_qty_total > 0 ? 'انتهت الطباعة، أرسلها إلى الضغط' : 'انتهت الطباعة') : act.kind === 'start' ? 'سجّل بدء الطباعة' : act.text}</button>{/if}
  {#if o}<button class="gh" on:click={details}>ملفات الطلبية</button>{/if}
  <button class="rd" on:click={waste}>عيب في الطباعة</button></div>
{#if act?.kind === 'finish' && act.off}<p class="nt">يُفعَّل زر الانتهاء عند اكتمال الأمتار الصالحة وتقييم الطبعات.</p>{/if}
<style>
  .g { --c: #8FF0BC; } .a { --c: #FFD58A; } .n { --c: #C9D3CE; }
  header { display: flex; align-items: center; gap: 14px; } header > div { flex: 1; min-width: 0; } h2 { margin: 0; font-size: 28px; font-weight: 700; display: flex; align-items: center; gap: 12px; flex-wrap: wrap; } .fn { font-size: 18px; overflow-wrap: anywhere; } h2 em { font-style: normal; font-size: 14px; display: inline-flex; align-items: center; gap: 8px; padding: 5px 14px; border-radius: 17px; color: #04140B; background: var(--c); } h2 i { width: 9px; height: 9px; border-radius: 50%; background: currentColor; } .beat { animation: beat 1.4s ease-out infinite; } @keyframes beat { from { box-shadow: 0 0 0 0 #04140B80; } to { box-shadow: 0 0 0 10px #04140B00; } }
  p { margin: 2px 0 0; color: var(--muted); font-size: 15px; } strong { font-size: 60px; line-height: 1; letter-spacing: -.03em; font-variant-numeric: tabular-nums; } strong small { font-size: 28px; color: #8FF0BC; }
  .st { position: relative; } .ov { position: absolute; z-index: 2; inset-inline: max(16px, 14%); top: 52%; padding: 18px 24px; border-radius: 28px; text-align: center; display: grid; gap: 4px; background: #09120DF7; box-shadow: inset 0 0 0 1.5px var(--c), 0 30px 60px -12px #000b; } .ov b { font-size: 24px; color: var(--c); } .ov span { font-size: 16px; line-height: 1.7; }
  .nt { margin: 0; padding: 0 6px; font-size: 14px; color: #FFD58A; }
  dl { margin: 0; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; } dl div { padding: 11px 16px; border-radius: 20px; background: #0000004d; box-shadow: inset 0 0 0 1px #ffffff14; } dt { font-size: 14px; color: var(--muted); } dd { margin: 0; font-size: 19px; font-weight: 700; font-variant-numeric: tabular-nums; text-align: right; } dd small { font-size: 14px; font-weight: 600; color: var(--muted); }
  .ac { position: sticky; bottom: 8px; z-index: 5; display: flex; flex-wrap: wrap; gap: 10px; margin: 0 -8px -6px; padding: 8px; border-radius: 38px; background: #101A15f2; } .ac button { min-height: 60px; padding: 0 22px; border-radius: 30px; font-size: 16px; font-weight: 600; } .go { flex: 1 1 260px; display: flex; align-items: center; justify-content: center; gap: 10px; background: #ffffff14; box-shadow: inset 0 0 0 1px #ffffff26; } .ac .go { font-size: 19px; font-weight: 700; } .go.hot { color: #04140B; background: linear-gradient(#6FE3A0, #2FA463); box-shadow: inset 0 1px 0 #ffffff80, 0 12px 28px -10px #2FA463cc; } .gh { background: #ffffff12; box-shadow: inset 0 0 0 1px #ffffff22; } .rd { color: #FFB4B4; background: #F05A5A1f; box-shadow: inset 0 0 0 1px #F05A5A5c; } .ac button:disabled { opacity: .45; cursor: not-allowed; } .ac button:not(:disabled):hover { filter: brightness(1.15); }
  @media (max-width: 760px) { dl { grid-template-columns: repeat(2, minmax(0, 1fr)); } strong { font-size: 44px; } .ov { inset-inline: 12px; } .ac { position: static; } }
</style>
