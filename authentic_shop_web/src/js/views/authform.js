import {html,mount,$} from '../lib/html.js';
import {signIn,signUp,magicLink,recover} from '../lib/auth.js';
const M={in:['Se connecter','Connexion'],up:['Créer mon compte','Inscription'],link:['Recevoir un lien','Lien par e-mail'],lost:['Réinitialiser','Mot de passe oublié']};
export function authForm(host,done,mode='in'){
  let kept='';
  const draw=()=>{
    const pw=mode==='in'||mode==='up';
    mount(host,html`<div class="auth"><div class="chips" role="group" aria-label="Accès au compte">${['in','up'].map(m=>html`<button type="button" class="chip" data-m="${m}" aria-pressed="${m===mode}">${M[m][1]}</button>`)}</div>
     <form><label class="field">Adresse e-mail<input type="email" name="email" required autocomplete="email" value="${kept}"></label>
     ${pw?html`<label class="field">Mot de passe<input type="password" name="password" required minlength="${mode==='up'?8:1}" autocomplete="${mode==='up'?'new-password':'current-password'}"></label>`:''}
     ${mode==='up'?html`<p class="fine">8 caractères au minimum. Un e-mail de confirmation vous sera envoyé.</p>`:mode==='link'?html`<p class="fine">Ouvrez le lien reçu sur cet appareil.</p>`:''}
     <button class="btn full">${M[mode][0]}</button><p class="msg" role="status"></p></form>
     <div class="row">${mode==='in'?html`<button class="lk" data-m="lost">Mot de passe oublié</button><button class="lk" data-m="link">Se connecter par lien e-mail</button>`:mode!=='up'?html`<button class="lk" data-m="in">Retour à la connexion</button>`:''}</div></div>`);
    const f=$('form',host),msg=$('.msg',host);
    f.onsubmit=async e=>{
      e.preventDefault();const b=$('.btn',f),email=f.email.value.trim();b.disabled=true;msg.className='msg';msg.textContent='Un instant…';
      try{
        if(mode==='in'){await signIn(email,f.password.value);return done()}
        if(mode==='up'){if(await signUp(email,f.password.value))return done();msg.textContent='Compte créé. Confirmez votre adresse avec le lien reçu par e-mail, puis connectez-vous.'}
        if(mode==='link'){await magicLink(email);msg.textContent='Lien envoyé. Consultez votre boîte e-mail, et les indésirables.'}
        if(mode==='lost'){await recover(email);msg.textContent='Si un compte existe, un lien de réinitialisation vient d’être envoyé.'}
        msg.className='msg ok';
      }catch(x){msg.className='msg bad';msg.textContent=x.message}finally{b.disabled=false}
    };
  };
  host.onclick=e=>{const b=e.target.closest('[data-m]');if(b){kept=$('[name=email]',host)?.value||'';mode=b.dataset.m;draw();$('[name=email]',host).focus()}};
  draw();
}
