<script>
  // « ما فهمتنيش » : le gérant écrit ce qu'il voulait dire ; l'assistant le relit avant chaque question suivante.
  import { onMount } from 'svelte';
  import { lessons } from '../lib/assistantStore.js';
  import { errMsg } from '../lib/sb.js';
  export let question = '';
  export let close = () => {};
  export let again = () => {};
  let meaning = '', saved = null, busy = false, error = '', list = [], open = false, input;
  onMount(() => { input?.focus({ preventScroll: true }); lessons.list().then(l => (list = l || [])).catch(() => {}); });
  async function save() { if (busy || meaning.trim().length < 2) return; busy = true; error = ''; try { saved = await lessons.add(question, meaning); list = [saved, ...list]; } catch (e) { error = errMsg(e); } finally { busy = false; } }
  async function forget(id) { error = ''; try { await lessons.remove(id); list = list.filter(x => x.id !== id); } catch (e) { error = errMsg(e); } }
</script>

<section class="learn">
  {#if saved}
    <b class="ok">تعلّمتها</b><div>«<bdi>{saved.question}</bdi>» = <bdi>{saved.meaning}</bdi></div>
    <button class="lk" on:click={() => again(`${question} (نقصد: ${saved.meaning})`)}>أعد السؤال الآن</button>
  {:else}
    <b>واش كنت تقصد؟</b><div class="sub">اكتبها بكلامك، ونحفظها للمرة الجاية.</div>
    <input bind:this={input} bind:value={meaning} maxlength="300" dir="auto" aria-label="واش كنت تقصد" placeholder="كي نقول الكبيرة، نقصد KJ DTF 2 NOIR" on:keydown={e => e.key === 'Enter' && !e.isComposing && save()} />
    <div class="act"><button class="go" disabled={busy || meaning.trim().length < 2} on:click={save}>علّمه</button><button class="no" on:click={close}>إلغاء</button></div>
  {/if}
  {#if error}<div class="er" role="alert">{error}</div>{/if}
  {#if list.length}<button class="lk" on:click={() => (open = !open)}>{open ? 'إخفاء ما تعلّمه' : `ما تعلّمه المساعد (${list.length})`}</button>
    {#if open}<ul>{#each list as l (l.id)}<li><span>«<bdi>{l.question}</bdi>» = <bdi>{l.meaning}</bdi></span><button aria-label="نسيان" title="نسيان" on:click={() => forget(l.id)}>×</button></li>{/each}</ul>{/if}{/if}
</section>

<style>
  .learn { border-radius: 22px; padding: 20px; background: #0A2816B8; border: 1px solid #26F06873; box-shadow: 0 0 34px #26F06829; animation: rise .5s cubic-bezier(.16,1,.3,1); } b { font-size: 21px; } .ok { color: #26F068; } .sub { color: #BFE8CD; margin: 4px 0 12px; }
  input { width: 100%; height: 52px; border-radius: 16px; border: 1px solid #96F0B959; background: #010503; color: #F0FFF5; padding: 0 16px; font-size: 16px; } input::placeholder { color: #8FB59E; } .act { display: flex; gap: 10px; margin-top: 12px; } .go { min-height: 46px; padding: 0 24px; border-radius: 23px; background: #26F068; color: #02140A; font-weight: 700; } .go:disabled { opacity: .45; } .no { min-height: 46px; padding: 0 16px; color: #BFE8CD; }
  .lk { min-height: 44px; margin-inline-end: 22px; color: #9BFFC4; font-weight: 600; } .er { color: #FF9C93; margin-top: 8px; } ul { list-style: none; margin: 4px 0 0; padding: 0; max-height: 210px; overflow-y: auto; } li { display: flex; align-items: center; gap: 8px; font-size: 15px; border-top: 1px solid #96F0B926; } li span { flex: 1; overflow-wrap: anywhere; } li button { width: 44px; height: 44px; font-size: 22px; color: #FF9C93; }
  @keyframes rise { from { transform: translateY(16px); opacity: 0; } } @media (prefers-reduced-motion: reduce) { .learn { animation: none; } }
</style>
