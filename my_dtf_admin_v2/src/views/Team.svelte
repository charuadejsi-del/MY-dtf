<script>
  import {liquidConfirm} from '../lib/liquidAsk.js';
  import NexusHeader from '../components/NexusHeader.svelte';
  import NexusMetric from '../components/NexusMetric.svelte';
  import Icon from '../components/Icon.svelte';
  let search='', roleFilter='all', showOff=false;
  import { sb, q, rpc, invokeAdmin, errMsg } from '../lib/sb.js';
  import { staff, openModal, toast, me } from '../lib/store.js';
  import { ROLE } from '../lib/fmt.js';
  import AddStaff from './AddStaff.svelte';
  import StaffPermissions from './StaffPermissions.svelte';
  import StaffPin from './StaffPin.svelte';
  let pinStatus={},pinError='',pinLoading=false,pinOwner=null,pinSeq=0;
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
  async function remove(s) {
    const n = prompt(`حذف ${s.full_name} نهائياً؟\nلن يستطيع الدخول أبداً ولا يمكن التراجع. سجل عمله (الطلبيات، الحضور، الأجور) يبقى.\n\nاكتب اسمه كما هو للتأكيد:`);
    if (n === null) return;
    try { await rpc('dtf_staff_delete', { p_user: s.id, p_confirm_name: n }); toast('حُذف الحساب نهائياً'); reload(); } catch (e) { toast(errMsg(e), true); }
  }

  async function setPass(s) { const p = prompt(`كلمة سر جديدة لـ ${s.full_name} (6 أحرف على الأقل):`); if (!p) return; try { await invokeAdmin({ action: 'set_password', user_id: s.id, password: p }); toast('تم تغيير كلمة السر'); } catch (e) { toast(errMsg(e), true); } }
  $: team = $staff.filter(s => s.role !== 'admin' && !s.deleted_at);
  $: offCount=team.filter(s=>!s.active).length;
  $: filtered=team.filter(s=>(showOff||s.active)&&(roleFilter==='all'||s.role===roleFilter)&&String(s.full_name||'').toLowerCase().includes(search.toLowerCase()));
</script>
<div class="nx"><NexusHeader title="إدارة الفريق" sub="حسابات الموظفين والأدوار والحضور" icon="team" code="WORKFORCE">{#if isAdmin}<button class="btn" on:click={()=>openModal(AddStaff,{onDone:reload})}><Icon name="plus" size={18}/> إضافة عضو</button>{/if}</NexusHeader><div class="nx-metrics"><NexusMetric label="أعضاء الفريق" value={team.length} icon="team"/><NexusMetric label="حسابات نشطة" value={team.filter(s=>s.active).length} icon="check"/><NexusMetric label="الطابعون" value={team.filter(s=>s.role==='printer').length} icon="machine"/></div><div class="row wrap"><input class="grow" bind:value={search} placeholder="البحث عن عامل"/><select style="width:auto" bind:value={roleFilter}><option value="all">كل الوظائف</option>{#each ['manager','designer','printer','counter','courier','presser'] as r}<option value={r}>{ROLE[r]}</option>{/each}</select>{#if offCount>0}<label class="btn quiet" style="cursor:pointer"><input type="checkbox" bind:checked={showOff} style="width:auto;margin-inline-end:6px"/>عرض الموقوفين ({offCount})</label>{/if}<a class="btn quiet" href="#attendance">الحضور</a><a class="btn quiet" href="#payroll">أجور العمال</a></div>
{#if isAdmin}<div class="row between wrap"><span class="muted small">حالة رموز الدخول الشخصية</span><button class="btn quiet sm" disabled={pinLoading} on:click={()=>loadPins($me?.id)}>تحديث حالة PIN</button></div>{#if pinError}<p class="notice red">{pinError}</p>{/if}{/if}
<div class="grid g3">
  {#each filtered as s (s.id)}
    <div class="card" class:off={!s.active}>
      <div class="row"><div class="av">{s.full_name[0]}</div><div class="grow"><h3>{s.full_name}</h3><div class="faint tiny ltr">{s.phone}</div></div><span class="chip c-amber">{ROLE[s.role]}</span></div>
      {#if isAdmin&&s.active&&typeof pinStatus[s.id]==='boolean'}<p class:green={pinStatus[s.id]} class:muted={!pinStatus[s.id]} class="small">{pinStatus[s.id]?'PIN مهيأ — جاهز للدخول':'PIN غير مهيأ — يحتاج إعداد المدير'}</p>{/if}
      <div class="row wrap" style="margin-top:12px;gap:6px">
        {#if isAdmin}<select value={s.role} on:change={e => setRole(s.id, e.currentTarget.value)} style="width:auto;padding:6px 10px">
          {#each ['manager', 'designer', 'printer', 'counter', 'courier', 'presser'] as r}<option value={r}>{ROLE[r]}</option>{/each}
        </select>
        <button class="btn quiet sm" on:click={()=>openModal(StaffPermissions,{worker:s})}>الصلاحيات</button>{#if s.active}<button class="btn quiet sm" disabled={pinLoading||typeof pinStatus[s.id]!=='boolean'} on:click={() => configurePin(s)}>{pinStatus[s.id]===true?'تغيير PIN':pinStatus[s.id]===false?'تهيئة PIN':'PIN — تحديث الحالة'}</button>{/if}
        <button class="btn quiet sm" on:click={() => setPass(s)}>كلمة السر</button>{/if}
        {#if s.id !== $me?.id}<button class="btn {s.active ? 'danger' : 'ghost'} sm" on:click={() => setActive(s)}>{s.active ? 'إيقاف' : 'تفعيل'}</button>
        <button class="btn danger sm" on:click={() => remove(s)}>حذف نهائي</button>{/if}
      </div>
    </div>
  {:else}<div class="card empty">أضف المسيّرين والمصمّمين والطابعين</div>{/each}
</div>
</div>
<style>
  .off { opacity: .55; }
  .av { width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; background: var(--card2); color: var(--gold); font-weight: 700; }
</style>
