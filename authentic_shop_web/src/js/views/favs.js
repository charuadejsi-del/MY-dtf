import {html,mount} from '../lib/html.js';
import {catalog,favIds,on} from '../lib/store.js';
import {card} from './parts.js';
export default async v=>{
  const list=await catalog();
  const draw=()=>{const f=list.filter(p=>favIds().includes(p.id));
    mount(v,html`<div class="wrap page"><h1>Mes favoris</h1>${f.length?html`<p class="sub-t">Conservés sur cet appareil.</p><div class="grid">${f.map(card)}</div>`:html`<div class="empty"><p>Touchez le cœur d’une création pour la retrouver ici. Vos favoris restent sur cet appareil.</p><a class="btn" href="/boutique">Voir la boutique</a></div>`}</div>`)};
  draw();
};
