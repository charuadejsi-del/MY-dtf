'use strict';
const el=id=>document.getElementById(id);
let busy=false,state={listening:false};
el('day').value=new Date(Date.now()+3600000).toISOString().slice(0,10);
function text(id,v){el(id).textContent=v;}
function controls(){el('start').disabled=busy||state.listening;el('stop').disabled=busy||!state.listening;el('refresh').disabled=busy;el('review').disabled=busy||state.listening;}
function show(s){state=s;text('state',s.listening?'En écoute':'Arrêté');text('total',String(s.total??0));text('contact',s.lastContact?new Date(s.lastContact).toLocaleString('fr-DZ',{timeZone:'Africa/Algiers'}):'—');text('detail','Reçus : '+(s.accepted??0)+' · Doublons : '+(s.duplicates??0)+' · Rejets : '+(s.rejected??0)+' · Erreurs TLS : '+(s.tlsFailures??0));controls();}
function rows(items){const root=el('rows');root.replaceChildren();if(!items.length){root.textContent='Aucun pointage pour cette date.';return;}for(const r of items){const node=document.createElement('div');node.className='entry';const a=document.createElement('b');a.textContent='Identifiant local : '+r.pin;const b=document.createElement('p');b.textContent=r.events.map(t=>new Date(t).toLocaleTimeString('fr-DZ',{timeZone:'Africa/Algiers'})).join(' · ');const c=document.createElement('p');c.textContent=r.issues.length?'À vérifier : '+r.issues.map(x=>({same_time_conflict:'pointages simultanés',rapid_punch:'pointages rapprochés',unpaired_punch:'entrée/sortie manquante'}[x]||x)).join(', '):r.minutes+' minutes estimées · '+r.pairs.length+' périodes · À valider';node.append(a,b,c);root.append(node);}}
async function action(kind){if(busy)return;busy=true;controls();text('message',kind==='start'?'Création du certificat local…':'');el('message').className='';try{if(kind==='start'){if(!/^[A-Za-z0-9]{6,32}$/.test(el('serial').value.trim()))throw Error('Numéro de série invalide');show(await window.pilot.start(el('serial').value.trim()));text('message','Serveur prêt. Effectuez un pointage.');}else if(kind==='review'){rows(await window.pilot.review(el('day').value));}else{show(await window.pilot[kind]());}}catch(e){text('message',e.message||'Erreur');el('message').className='error';}finally{busy=false;controls();}}
for(const [id,kind] of [['start','start'],['stop','stop'],['refresh','status'],['review','review']])el(id).addEventListener('click',()=>action(kind));
el('day').addEventListener('change',()=>el('rows').replaceChildren());
void action('status');
setInterval(()=>{if(state.listening&&!busy)void action('status');},5000);
