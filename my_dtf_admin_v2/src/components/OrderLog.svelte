<script>
  // Journal unique : étapes de la commande et passages du colis, plus les personnes, l'avis et les problèmes signalés.
  import { sb, q } from '../lib/sb.js';
  import { staffName } from '../lib/store.js';
  import { dt, STATUS } from '../lib/fmt.js';
  import { STAGES } from '../lib/adminViews.js';
  import { TANK, stageIndex } from '../lib/orderBoard.js';
  import { timeline } from '../lib/orderView.js';
  export let o; export let events = [];
  let issues = [], rating = null, failed = false;
  async function more(id) { failed = false; try { [issues, rating] = await Promise.all([q(sb.from('dtf_issues').select('*').eq('order_id', id).order('created_at')), q(sb.from('dtf_ratings').select('*').eq('order_id', id).maybeSingle()).catch(() => null)]); } catch (_) { failed = true; } }
  $: more(o.id);
  $: list = timeline(events, o.ship_events);
  const who = e => { const n = !e.actor ? '' : e.actor === o.client_id ? 'الزبون' : staffName(e.actor); return n === '—' ? '' : n; };
  const color = e => (e.ship ? '#7FEBDC' : ['cancelled', 'rejected'].includes(e.status) ? '#F05A5A' : TANK[STAGES[stageIndex(e.status)]?.id]?.c0 || '#5CC98A');
  $: facts = [['المصمّم', o.designer_id ? staffName(o.designer_id) : o.order_kind === 'ready' ? 'لا أحد، ملف جاهز' : 'لم يُحدَّد'], ['الطابع', o.printer_id ? staffName(o.printer_id) : 'لم يُحدَّد'], ['نوع الطلبية', [o.order_source === 'counter' ? 'يدوية من الكونتوار' : 'من الزبون', o.order_kind === 'ready' ? 'ملف جاهز' : 'تحتاج تصميماً'].join('، ')], ['خيارات الزبون', o.opt_label || 'لا يوجد'], ['وصلت', dt(o.created_at)]];
</script>
<div class="lg">
  <ol class="bx">{#each list as e (e.k)}<li><i style="background:{color(e)}"></i><div class="l"><b>{e.ship || STATUS[e.status]?.[0] || e.status}</b><time>{dt(e.iso)}</time></div>{#if e.ship ? e.place || e.reason : who(e) || e.note}<small dir="auto">{[e.ship ? e.place : who(e), e.note].filter(Boolean).join('، ')}{#if e.reason}<span class="red">{e.place ? '، ' : ''}{e.reason}</span>{/if}</small>{/if}</li>{:else}<li>لا يوجد شيء بعد.</li>{/each}</ol>
  <div class="bx kv">{#each facts as [k, v]}<div><span>{k}</span><b dir="auto">{v}</b></div>{/each}
    <div><span>تقييم الزبون</span><b>{#if rating}<span class="stars" role="img" aria-label="{rating.stars} من 5">{'★'.repeat(rating.stars)}<i>{'★'.repeat(5 - rating.stars)}</i></span>{:else}{failed ? 'تعذّرت القراءة' : 'لم يقيّم بعد'}{/if}</b></div>{#if rating?.comment}<p dir="auto">{rating.comment}</p>{/if}
    <div><span>المشاكل المسجّلة</span><b class:red={issues.length}>{failed ? 'تعذّرت القراءة' : issues.length || 'لا شيء'}</b></div>{#each issues as i (i.id)}<p class="iss" dir="auto">{i.description} <time>{dt(i.created_at)}</time></p>{/each}</div>
</div>
<style>
  .lg { display: flex; flex-direction: column; gap: 14px; } .bx { padding: 14px 18px; border: 1px solid #24372B; border-radius: 20px; background: #131F18; } ol { list-style: none; } li { position: relative; padding: 5px 24px 8px 0; } li > i { position: absolute; right: 0; top: 12px; width: 11px; height: 11px; border-radius: 50%; } li:not(:last-child)::before { content: ''; position: absolute; right: 5px; top: 23px; bottom: -12px; width: 2px; background: #2C4437; } .l { display: flex; justify-content: space-between; gap: 10px; } .l b { font-weight: 600; } time { flex: none; font-size: 14px; color: #A6B7AD; } small { display: block; font-size: 14px; color: #B8C7BE; overflow-wrap: anywhere; text-align: right; }
  .kv { padding: 8px 18px; } .kv > div { display: flex; justify-content: space-between; align-items: baseline; gap: 14px; padding: 6px 0; } .kv > div > span { flex: none; color: #A6B7AD; } .kv b { font-weight: 600; text-align: left; min-width: 0; overflow-wrap: anywhere; } .stars { color: #FFD66B; letter-spacing: 2px; } .stars i { color: #33463B; font-style: normal; } p { padding: 4px 0 8px; font-size: 14px; color: #C3D1C9; } .iss { color: #FFC9C2; } .red { color: #FF8E8E; }
</style>
