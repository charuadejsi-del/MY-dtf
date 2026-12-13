<script>
  import { afterUpdate } from 'svelte';
  import { messages, orders, settings, toast } from '../lib/store.js';
  import { sendMessage, markChatRead, loadSections } from '../lib/api.js';
  import { errMsg } from '../lib/sb.js';
  import { dt, num } from '../lib/fmt.js';
  import ShopStatus from '../components/ShopStatus.svelte';
  export let param = '';
  const prompts=['أين وصلت طلبيتي؟','أريد تعديل التصميم','استفسار عن الأسعار','لدي مشكلة في الطلبية'];
  let text = '', orderId = sessionStorage.getItem('chatOrder') || '', busy = false, box;
  sessionStorage.removeItem('chatOrder');
  let lastUnread='',unreadKey='';
  $: unreadKey=$messages.filter(m=>m.from_staff&&!m.read_by_client).map(m=>m.id).join(',');
  $: if(unreadKey&&unreadKey!==lastUnread){lastUnread=unreadKey;void markChatRead();}else if(!unreadKey)lastUnread='';
  afterUpdate(() => { if (box) box.scrollTop = box.scrollHeight; });
  $: codes = Object.fromEntries($orders.map(o => [o.id, o.code]));
  async function send() {
    if (!text.trim()||busy) return; busy = true;
    try { await sendMessage(text.trim(), orderId || null); text = ''; await loadSections(['messages']); } catch (e) { toast(errMsg(e), true); }
    busy = false;
  }
</script>
<div class="chat card"><div class="support-head"><div class="support-icon">✉</div><div><h2>مركز الدعم</h2><span class="muted small">تواصل مع فريق الورشة</span></div></div>
  {#if $settings?.is_open === false}<ShopStatus detail="قد يتأخر الرد حتى فتح الورشة" />{/if}
  <div class="msgs" bind:this={box}>
    {#each $messages as x (x.id)}
      <div class="m" class:mine={!x.from_staff}><div class="b">{#if x.order_id}<div class="tiny faint">طلبية {num(codes[x.order_id] || '')}</div>{/if}{x.body}<div class="tiny faint t">{dt(x.created_at)}</div></div></div>
    {:else}<div class="support-welcome"><h3>كيف يمكننا مساعدتك؟</h3><p class="muted small">اختر سؤالاً أو اكتب رسالتك الخاصة.</p>{#each prompts as p}<button class="btn quiet" on:click={()=>text=p}>{p}</button>{/each}</div>{/each}
  </div>
  <label class="context">ربط الرسالة بطلبية<select bind:value={orderId}><option value="">بدون طلبية</option>{#each $orders as o}<option value={o.id}>طلبية {o.code}</option>{/each}</select></label>
  <div class="row compose"><input class="grow" placeholder="اكتب رسالتك..." bind:value={text} on:keydown={e => e.key === 'Enter' && send()} />
    <button class="btn" disabled={busy || !text.trim()} on:click={send}>إرسال</button>
  </div>
</div>
<style>
  .chat { display: flex; flex-direction: column; gap: 10px; height: calc(100vh - 160px); min-height: 420px; }
  .msgs { flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; padding: 4px; }
  .m { display: flex; justify-content: flex-end; } .m.mine { justify-content: flex-start; }
  .b { max-width: 78%; padding: 10px 13px; border-radius: 16px 16px 16px 4px; background: var(--card2); white-space: pre-wrap; }
  .mine .b { border-radius: 16px 16px 4px 16px; background: linear-gradient(180deg, #6FD39A, #2B9A5C); color: var(--accent-ink); }
  .mine .faint { color: #ffffffaa; } .t { margin-top: 4px; }
  @media (max-width: 800px) { .chat { height: calc(100vh - 190px); }  }
.support-head{display:flex;align-items:center;gap:12px;border-bottom:1px solid var(--line);padding-bottom:10px}.support-head h2{margin:0;font-size:18px}.support-icon{display:grid;place-items:center;width:44px;height:44px;background:var(--accent-soft);border-radius:13px;color:var(--accent3);font-size:24px}.support-welcome{display:grid;gap:9px;padding:15px 0}.support-welcome h3,.support-welcome p{margin:0}.support-welcome button{justify-content:flex-start}.context{display:grid;gap:5px;font-size:12px;color:var(--muted)}.context select{width:100%}.chat{min-height:480px;height:calc(100dvh - 175px)}
</style>
