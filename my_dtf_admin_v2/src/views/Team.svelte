<script>
  import {liquidConfirm} from '../lib/liquidAsk.js';
  import NexusHeader from '../components/NexusHeader.svelte';
  import NexusMetric from '../components/NexusMetric.svelte';
  import Icon from '../components/Icon.svelte';
  let search='', roleFilter='all', showOff=false;
  import { sb, q, rpc, errMsg } from '../lib/sb.js';
  import { staff, openModal, toast, me } from '../lib/store.js';
  import { ROLE } from '../lib/fmt.js';
  import AddStaff from './AddStaff.svelte';
  import StaffPermissions from './StaffPermissions.svelte';
  import StaffPin from './StaffPin.svelte';
  import SetPassword from './SetPassword.svelte';
  import RemoveStaff from './RemoveStaff.svelte';
  const ROLES = ['manager','designer','printer','counter','courier','presser'];
  const TONE = {manager:'amber',designer:'violet',printer:'blue',counter:'teal',courier:'orange',presser:'green'};
  let pinStatus={},pinError='',pinLoading=false,pinOwner=null,pinSeq=0,leaving=new Set();
  async function loadPins(owner){if(!owner)return;const seq=++pinSeq;pinLoading=true;pinError='';try{const data=await rpc('dtf_staff_pin_status');if(seq===pinSeq&&$me?.id===owner&&$me?.role==='admin')pinStatus=data||{};}catch(e){if(seq===pinSeq&&$me?.id===owner)pinError=errMsg(e);}finally{if(seq===pinSeq)pinLoading=false;}}
  $: if($me?.role==='admin'&&$me?.id!==pinOwner){pinOwner=$me.id;pinStatus={};loadPins(pinOwner);}else if($me?.role!=='admin'){pinOwner=null;pinStatus={};pinError='';}
  function pinSaved(id){pinStatus={...pinStatus,[id]:true};}
  function configurePin(s){if(typeof pinStatus[s.id]!=='boolean'){loadPins($me?.id);return;}openModal(StaffPin,{worker:s,existing:pinStatus[s.id],onDone:pinSaved});}
  async function reload() { staff.set(await rpc('dtf_team_list')); if($me?.role==='admin')await loadPins($me.id); }
  $: isAdmin = $me?.role === 'admin';
  async function setRole(id, role) { try { await q(sb.from('dtf_profiles').update({ role }).eq('id', id)); toast('تم تغيير الدور'); reload(); } catch (e) { toast(errMsg(e), true); } }
  async function setActive(s) {
    if (s.active && !await liquidConfirm(`إيقاف حساب ${s.full_name}؟ لن يستطيع الدخول.`,{danger:true})) return;
    try { await rpc('dtf_staff_set_active', { p_user: s.id, p_active: !s.active }); toast(s.active ? 'أُوقف الحساب وقُطعت جلساته' : 'فُعّل الحساب'); reload(); } catch (e) { toast(errMsg(e), true); }
  }
  // Suppression définitive : confirmation dans une fenêtre dédiée (RemoveStaff), puis la carte
  // disparaît tout de suite avec une animation avant que la liste ne se recharge pour de bon.
  function remove(s) {
    openModal(RemoveStaff, { worker: s, onDone: id => {
      leaving = new Set([...leaving, id]);
      setTimeout(() => { leaving.delete(id); leaving = leaving; reload(); }, 280);
    }});
  }
  $: team = $staff.filter(s => s.role !== 'admin' && !s.deleted_at);
  $: offCount=team.filter(s=>!s.active).length;
  $: filtered=team.filter(s=>(showOff||s.active)&&(roleFilter==='all'||s.role===roleFilter)&&String(s.full_name||'').toLowerCase().includes(search.toLowerCase()));
</script>
<div class="nx tm">
  <NexusHeader title="إدارة الفريق" sub="حسابات الموظفين والأدوار والحضور" icon="team" code="WORKFORCE">
    {#if isAdmin}<button class="btn" on:click={()=>openModal(AddStaff,{onDone:reload})}><Icon name="plus" size={18}/> إضافة عضو</button>{/if}
  </NexusHeader>
  <div class="nx-metrics">
    <NexusMetric label="أعضاء الفريق" value={team.length} icon="team"/>
    <NexusMetric label="حسابات نشطة" value={team.filter(s=>s.active).length} icon="check"/>
    <NexusMetric label="الطابعون" value={team.filter(s=>s.role==='printer').length} icon="machine"/>
    {#if offCount>0}<NexusMetric label="موقوفون" value={offCount} icon="power" tone="red"/>{/if}
  </div>

  <div class="tm-bar">
    <div class="tm-search"><Icon name="search" size={17}/><input class="grow" bind:value={search} placeholder="البحث عن عامل"/></div>
    <select style="width:auto" bind:value={roleFilter}>
      <option value="all">كل الوظائف</option>
      {#each ROLES as r}<option value={r}>{ROLE[r]}</option>{/each}
    </select>
    {#if offCount>0}<label class="tm-sw"><span class="sw"><input type="checkbox" bind:checked={showOff}/><i></i></span>عرض الموقوفين ({offCount})</label>{/if}
    <div class="tm-links"><a class="btn quiet sm" href="#attendance"><Icon name="clock" size={16}/>الحضور</a><a class="btn quiet sm" href="#payroll"><Icon name="coins" size={16}/>أجور العمال</a></div>
  </div>

  {#if isAdmin}
    <div class="tm-pin-bar"><Icon name="pin" size={16}/><span class="grow muted small">حالة رموز الدخول الشخصية</span><button class="btn quiet sm" disabled={pinLoading} on:click={()=>loadPins($me?.id)}><Icon name="refresh" size={15}/> تحديث حالة PIN</button></div>
    {#if pinError}<p class="notice bad small">{pinError}</p>{/if}
  {/if}

  <div class="tm-grid">
    {#each filtered as s (s.id)}
      <div class="m-card" class:off={!s.active} class:leaving={leaving.has(s.id)}>
        <div class="m-top">
          <span class="m-av" data-tone={TONE[s.role]||'gray'}>
            {s.full_name[0]}
            <i class="m-dot" class:on={s.active}></i>
          </span>
          <div class="grow m-id">
            <h3>{s.full_name}</h3>
            <div class="faint tiny ltr">{s.phone || '—'}</div>
          </div>
          <span class="chip c-{TONE[s.role]||'gray'}">{ROLE[s.role]}</span>
        </div>

        {#if isAdmin && s.active && typeof pinStatus[s.id]==='boolean'}
          <button class="m-pin chip c-{pinStatus[s.id]?'green':'gray'}" disabled={pinLoading} on:click={()=>configurePin(s)}>
            <Icon name="pin" size={13}/> {pinStatus[s.id] ? 'PIN مهيأ — جاهز للدخول' : 'PIN غير مهيأ — اضغط للتهيئة'}
          </button>
        {:else if !s.active}
          <div class="m-stopped"><Icon name="power" size={13}/> الحساب موقوف</div>
        {/if}

        {#if isAdmin}
          <div class="m-role">
            <select value={s.role} on:change={e => setRole(s.id, e.currentTarget.value)}>
              {#each ROLES as r}<option value={r}>{ROLE[r]}</option>{/each}
            </select>
          </div>
          <div class="m-icons">
            <button class="m-ic" title="الصلاحيات" on:click={()=>openModal(StaffPermissions,{worker:s})}><Icon name="shield" size={17}/></button>
            {#if s.active}<button class="m-ic" title={pinStatus[s.id]===true?'تغيير PIN':'تهيئة PIN'} disabled={pinLoading||typeof pinStatus[s.id]!=='boolean'} on:click={()=>configurePin(s)}><Icon name="key" size={17}/></button>{/if}
            <button class="m-ic" title="كلمة السر" on:click={()=>openModal(SetPassword,{worker:s})}><Icon name="lock" size={17}/></button>
          </div>
        {/if}

        {#if s.id !== $me?.id}
          <div class="m-danger">
            <button class="btn {s.active ? 'danger' : 'ghost'} sm grow" on:click={() => setActive(s)}><Icon name="power" size={15}/> {s.active ? 'إيقاف' : 'تفعيل'}</button>
            <button class="btn danger sm" on:click={() => remove(s)}><Icon name="trash" size={15}/> حذف نهائي</button>
          </div>
        {/if}
      </div>
    {:else}<div class="card empty">أضف المسيّرين والمصمّمين والطابعين</div>{/each}
  </div>
</div>
<style>
  .tm-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
  .tm-search { flex: 1 1 220px; min-width: 180px; display: flex; align-items: center; gap: 9px; padding: 0 13px; border-radius: 13px; background: var(--bg2); border: 1px solid var(--line); color: var(--faint); }
  .tm-search:focus-within { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-soft); }
  .tm-search input { border: 0; background: none; padding: 11px 0; box-shadow: none; }
  .tm-search input:focus { box-shadow: none; }
  .tm-sw { display: flex; align-items: center; gap: 9px; font-size: 13.5px; color: var(--muted); cursor: pointer; white-space: nowrap; }
  .tm-links { display: flex; gap: 8px; margin-inline-start: auto; }
  .sw { position: relative; display: inline-block; width: 40px; height: 23px; flex: none; }
  .sw input { opacity: 0; width: 0; height: 0; position: absolute; }
  .sw i { position: absolute; inset: 0; border-radius: 999px; background: var(--card3); transition: background .2s; }
  .sw i::after { content: ''; position: absolute; top: 2.5px; right: 2.5px; width: 18px; height: 18px; border-radius: 50%; background: #fff; transition: transform .2s; }
  .sw input:checked + i { background: var(--accent); } .sw input:checked + i::after { transform: translateX(-17px); }

  .tm-pin-bar { display: flex; align-items: center; gap: 10px; padding: 4px 2px; color: var(--faint); }

  .tm-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr)); gap: 14px; }
  .m-card { display: grid; gap: 12px; padding: 17px 18px; border-radius: 24px; background: linear-gradient(165deg, #15221b, #0f1813); border: 1px solid var(--line2); box-shadow: 0 1px 0 #ffffff08 inset, 0 10px 26px -18px #000; transition: opacity .28s ease, transform .28s ease, box-shadow .2s; }
  .m-card:hover { border-color: #345744; box-shadow: 0 16px 34px -16px #000a, 0 1px 0 #ffffff10 inset; }
  .m-card.off { opacity: .6; }
  .m-card.leaving { opacity: 0; transform: scale(.92) translateY(6px); pointer-events: none; }

  .m-top { display: flex; align-items: center; gap: 13px; }
  .m-id { min-width: 0; } .m-id h3 { font-size: 15.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .m-av { position: relative; flex: none; width: 46px; height: 46px; border-radius: 50%; display: grid; place-items: center; font-weight: 800; font-size: 17px; color: var(--k); background: color-mix(in srgb, var(--k) 20%, #0d1712); box-shadow: 0 0 0 2px color-mix(in srgb, var(--k) 45%, transparent); }
  .m-av[data-tone=amber] { --k: var(--amber); } .m-av[data-tone=violet] { --k: var(--violet); } .m-av[data-tone=blue] { --k: var(--blue); }
  .m-av[data-tone=teal] { --k: var(--teal); } .m-av[data-tone=orange] { --k: var(--orange); } .m-av[data-tone=green] { --k: var(--green); } .m-av[data-tone=gray] { --k: var(--muted); }
  .m-dot { position: absolute; bottom: -1px; left: -1px; width: 13px; height: 13px; border-radius: 50%; background: var(--faint); border: 2px solid #0f1813; }
  .m-dot.on { background: var(--green); box-shadow: 0 0 0 0 #34D39988; animation: tmPulse 1.8s infinite; }
  @keyframes tmPulse { 0% { box-shadow: 0 0 0 0 #34D39977; } 70% { box-shadow: 0 0 0 7px #34D39900; } 100% { box-shadow: 0 0 0 0 #34D39900; } }

  .m-pin { align-self: start; border: 0; cursor: pointer; }
  .m-stopped { display: flex; align-items: center; gap: 6px; font-size: 12.5px; color: var(--faint); }

  .m-role select { font-size: 13.5px; padding: 9px 11px; }
  .m-icons { display: flex; gap: 8px; }
  .m-ic { flex: 1; min-height: 40px; border-radius: 12px; display: grid; place-items: center; background: var(--card2); border: 1px solid var(--line2); color: var(--accent2); transition: background .15s, transform .15s; }
  .m-ic:hover:not(:disabled) { background: var(--card3); transform: translateY(-1px); }
  .m-ic:disabled { opacity: .4; cursor: not-allowed; }

  .m-danger { display: flex; gap: 8px; padding-top: 10px; border-top: 1px dashed var(--line2); }
  @media (prefers-reduced-motion: reduce) { .m-dot.on { animation: none; } }
</style>
