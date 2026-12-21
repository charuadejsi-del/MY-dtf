import {html,mount} from '../lib/html.js';
import {meta} from '../main.js';
export default v=>{meta('Page introuvable — AUTHENTIC','');mount(v,html`<div class="wrap page empty"><h1>Cette page n’existe pas</h1><p>Le lien est incomplet, ou la création n’est plus proposée.</p><a class="btn" href="/boutique">Voir la boutique</a></div>`)};
