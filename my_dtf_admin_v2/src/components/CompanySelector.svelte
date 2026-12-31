<script>
  import { createEventDispatcher } from 'svelte';
  export let owner = '';
  const dispatch = createEventDispatcher();
</script>

<section class="company-access" aria-label="Sélection de l'entreprise">
  <div class="access-head">
    <span class="eyebrow">DZTICIEN BUSINESS CONNECT</span>
    <h1>Choisissez votre entreprise</h1>
    <p>Bienvenue {owner}. Votre compte administrateur donne accès aux espaces autorisés, sans mélanger leur comptabilité.</p>
  </div>
  <div class="company-options">
    <button type="button" class="company-card graphic" on:click={() => dispatch('choose', 'debieb')}>
      <span class="identity"><img src="/logo.png" width="72" height="72" alt="Logo debieb Graphic" /></span>
      <span class="company-name">debieb <b>Graphic</b></span>
      <span class="company-desc">Production · Machines · Commandes · Caisse</span>
      <span class="company-state">● Atelier actif</span>
      <span class="company-action">Ouvrir l'atelier →</span>
    </button>
    <button type="button" class="company-card authentic" on:click={() => dispatch('choose', 'authentic')}>
      <span class="identity authentic-mark" aria-hidden="true">A</span>
      <span class="company-name">AUTHENTIC</span>
      <span class="company-desc">Packaging · Vente · Conception · Gestion</span>
      <span class="company-state">● Espace de gestion — phase 1</span>
      <span class="company-action">Ouvrir AUTHENTIC →</span>
    </button>
  </div>
  <footer class="access-foot">
    <span>Un seul accès administrateur. Les données de chaque entreprise restent séparées.</span>
    <button type="button" class="signout" on:click={() => dispatch('logout')}>Se déconnecter</button>
  </footer>
</section>

<style>
  .company-access { min-height:100vh; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:30px; padding:38px 20px; background:radial-gradient(circle at 15% 10%, #2FA46318, transparent 40%),radial-gradient(circle at 85% 90%, #D2A95514,transparent 38%),#0B120E; color:#EEF4F0; }
  .access-head { width:min(820px,100%); text-align:center; }
  .eyebrow { display:inline-block; font-size:12px; font-weight:700; letter-spacing:2px; color:#5CC98A; margin-bottom:14px; }
  h1 { font-size:clamp(25px,4vw,38px); line-height:1.25; margin-bottom:12px; }
  p { color:#A6B7AD; line-height:1.65; }
  .company-options { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:20px; width:min(820px,100%); }
  .company-card { color:#EEF4F0; text-align:left; display:flex; flex-direction:column; align-items:flex-start; gap:13px; min-height:295px; padding:26px; border:1px solid #2A3D32; border-radius:20px; background:linear-gradient(150deg,#15221A,#0E1711); transition:border-color .15s,transform .15s; }
  .company-card:hover,.company-card:focus-visible { border-color:#5CC98A; transform:translateY(-2px); outline-offset:4px; }
  .company-card.authentic { background:linear-gradient(150deg,#241F13,#111710); }
  .company-card.authentic:hover,.company-card.authentic:focus-visible { border-color:#D7B66B; }
  .identity { display:flex; align-items:center; height:76px; }
  .identity img { object-fit:contain; border-radius:50%; }
  .authentic-mark { width:72px; height:72px; display:grid; place-items:center; border:2px solid #D7B66B; border-radius:14px; color:#EFCF83; font-size:42px; font-weight:900; }
  .company-name { font-weight:800; font-size:27px; }
  .company-name b { color:#5CC98A; }
  .company-desc { color:#C7D5CD; font-size:14px; }
  .company-state { font-size:12px; color:#5CC98A; }
  .authentic .company-state { color:#E0BF77; }
  .company-action { margin-top:auto; font-weight:800; color:#8EE2B0; }
  .authentic .company-action { color:#F3D38A; }
  .access-foot { width:min(820px,100%); display:flex; gap:20px; align-items:center; justify-content:space-between; color:#A6B7AD; font-size:13px; }
  .signout { border:1px solid #3A4C40; padding:10px 14px; border-radius:12px; white-space:nowrap; }
  .signout:hover { border-color:#5CC98A; }
  @media(max-width:640px){ .company-options{grid-template-columns:1fr;} .company-card{min-height:240px;} .access-foot{flex-direction:column;text-align:center;} }
</style>
