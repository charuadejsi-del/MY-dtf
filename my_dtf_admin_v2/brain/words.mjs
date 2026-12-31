// Mots courants des phrases d'apprentissage : ils ne sont jamais pris pour le nom approché d'une personne.
import {M,P} from './phrases.mjs';import {bare,clean} from '../src/lib/brain/text.js';
export const WORDS=[...new Set([...Object.values(M),...Object.values(P)].join(' ').replace(/\$[a-zA-Z]+/g,' ').split(/[^\p{L}\p{N}']+/u).flatMap(w=>/^[A-Z]$/.test(w)?[]:clean(w).split(/[^\p{L}\p{N}]+/u)).filter(w=>w.length>1).flatMap(w=>[w,bare(w)]))].sort();
