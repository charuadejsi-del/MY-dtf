<script>
  import { lang, setLang } from '../lib/i18n.js';
</script>

<div class="lang" dir="ltr">
  <button type="button" class:on={lang === 'ar'} aria-pressed={lang === 'ar'} on:click={() => lang !== 'ar' && setLang('ar')}>العربية</button>
  <button type="button" class:on={lang === 'fr'} aria-pressed={lang === 'fr'} on:click={() => lang !== 'fr' && setLang('fr')}>Français</button>
</div>

<style>
  .lang { display: flex; gap: 4px; justify-content: center; margin: 12px auto 0; }
  button { padding: 7px 16px; border-radius: 999px; border: 1px solid var(--line); color: var(--muted); font-size: 13px; }
  button.on { background: var(--accent-soft); color: var(--accent3); border-color: var(--accent-line); }
</style>
