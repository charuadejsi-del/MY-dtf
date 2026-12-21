import {writable} from 'svelte/store';import {createEventReads} from './eventReads.js';import {rpc} from './sb.js';
const cache=createEventReads(),dirty=new Set();
export const catalogTick=writable(0),quotesTick=writable(0),detailsTick=writable(0);
const signals={catalog:catalogTick,quotes:quotesTick,details:detailsTick};
export function catalogScope(owner){cache.setScope(owner||null);dirty.clear()}
function changed(key){cache.invalidate(key);if(typeof document!=='undefined'&&document.hidden){dirty.add(key);return;}signals[key].update(n=>n+1)}
export const catalogChanged=()=>changed('catalog');
export const quotesChanged=()=>changed('quotes');
export const detailsChanged=()=>changed('details');
export const readDetail=(key,loader)=>cache.read('details',key,loader);
export function flushCatalog(){if(typeof document!=='undefined'&&document.hidden)return;for(const key of dirty)signals[key].update(n=>n+1);dirty.clear()}
export function catalogLive(healthy,{preserve=false}={}){if(cache.setHealthy(healthy,{preserve})&&healthy&&!preserve){catalogChanged();quotesChanged();detailsChanged()}}
export const readCatalog=(force=false)=>cache.read('catalog','display',()=>rpc('dtf_client_catalog'),{force,ttl:300000,offlineTtl:300000});
export const readQuotes=(force=false)=>cache.read('quotes','display',()=>rpc('dtf_client_quotes_list'),{force,ttl:60000});
