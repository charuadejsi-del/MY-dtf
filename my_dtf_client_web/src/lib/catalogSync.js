import {writable} from 'svelte/store';import {createEventReads} from './eventReads.js';import {rpc} from './sb.js';
const cache=createEventReads();export const catalogTick=writable(0);
export function catalogScope(owner){cache.setScope(owner||null)}
export function catalogChanged(){cache.invalidate('catalog');catalogTick.update(n=>n+1)}
export function catalogLive(healthy){if(cache.setHealthy(healthy))catalogChanged()}
export const readCatalog=(force=false)=>cache.read('catalog','display',()=>rpc('dtf_client_catalog'),{force});
