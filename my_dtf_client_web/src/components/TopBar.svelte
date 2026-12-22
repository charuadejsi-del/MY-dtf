<script>
  // Barre du haut du site client : marque, navigation (grand écran), bouton « طلبية جديدة », actualisation, notifications.
  // Présentation seule : la navigation reste celle de App.svelte (liens #/...).
  import { createEventDispatcher } from 'svelte';
  import { CONFIG } from '../config.js';
  import Icon from './Icon.svelte';
  export let nav = []; export let route = ''; export let unread = 0; export let unreadChat = 0; export let refreshing = false;
  const dispatch = createEventDispatcher();
</script>
<header class="top">
  <a href="#/" class="brand"><img src="/logo.png" alt="" width="36" height="36" /><b>{CONFIG.appName}</b></a>
  <nav class="desk" aria-label="القائمة الرئيسية">{#each nav.filter(n => n[0] !== 'new') as [id, ic, t]}<a href="#/{id === 'home' ? '' : id}" class:on={route === id} aria-current={route === id ? 'page' : undefined}><Icon name={ic} size={18} />{t}{#if id === 'chat' && unreadChat}<span class="badge">{unreadChat}</span>{/if}</a>{/each}</nav>
  <a class="cta" class:on={route === 'new'} href="#/new" aria-current={route === 'new' ? 'page' : undefined}><Icon name="plus" size={18} /><span>طلبية جديدة</span></a>
  <button class="tool" type="button" aria-label="تحديث البيانات" title="تحديث البيانات" on:click={() => dispatch('refresh')} disabled={refreshing}><span class:spin={refreshing}>↻</span></button>
  <a class="tool bell" href="#/notifications" aria-label="الإشعارات"><Icon name="inbox" size={21} />{#if unread}<span class="badge">{unread}</span>{/if}</a>
</header>
<style>
  .top { position: sticky; top: 0; z-index: 40; display: flex; align-items: center; gap: 10px; padding: 10px 18px; background: #0A110DCC; -webkit-backdrop-filter: blur(16px) saturate(140%); backdrop-filter: blur(16px) saturate(140%); border-bottom: 1px solid var(--line); }
  .brand { display: flex; align-items: center; gap: 10px; color: var(--text); font-size: 17px; white-space: nowrap; }
  .brand img { border-radius: 50%; filter: drop-shadow(0 3px 10px #2FA46333); }
  .desk { display: flex; gap: 2px; margin-inline: 14px auto; padding: 4px; border-radius: 16px; background: #ffffff08; border: 1px solid var(--line); }
  .desk a { display: flex; align-items: center; gap: 7px; padding: 8px 14px; border-radius: 12px; color: var(--muted); font-weight: 500; font-size: 14px; white-space: nowrap; }
  .desk a:hover { color: var(--text); }
  .desk a.on { background: var(--accent-soft); color: var(--accent3); box-shadow: 0 0 0 1px var(--accent-line) inset; }
  .cta { display: inline-flex; align-items: center; gap: 7px; min-height: 44px; padding: 0 16px; border-radius: 14px; font-weight: 700; font-size: 14px; white-space: nowrap; color: var(--accent-ink); background: linear-gradient(180deg, #6FD39A, #2B9A5C); box-shadow: 0 6px 18px #2B9A5C33, 0 1px 0 #ffffff50 inset; }
  .cta.on { filter: brightness(1.08); }
  .tool { position: relative; display: grid; place-items: center; width: 44px; height: 44px; border-radius: 14px; color: var(--text); background: #ffffff08; border: 1px solid var(--line); font-size: 22px; line-height: 1; cursor: pointer; }
  .tool:hover { border-color: var(--line2); } .tool:disabled { opacity: .5; }
  .bell .badge { position: absolute; top: -5px; left: -5px; }
  .spin { display: inline-block; animation: spin .8s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  @media (max-width: 1000px) { .brand b { display: none; } .desk { margin-inline: 6px auto; } .desk a { padding: 8px 10px; gap: 5px; } .desk a :global(svg) { display: none; } }
  @media (max-width: 800px) { .brand b { display: inline; } .desk { display: none; } .cta { margin-inline-start: auto; } }
  @media (max-width: 420px) { .top { padding: 10px 12px; gap: 8px; } .brand b { display: none; } }
  @media (prefers-reduced-motion: reduce) { .spin { animation: none; } }
</style>
