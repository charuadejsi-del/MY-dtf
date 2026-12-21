import {writable,get} from 'svelte/store';
import {createDisplayCache} from './displayCache.js';
import {rpc} from './sb.js';
import {me} from './store.js';
const cache=createDisplayCache({ttl:60000});
export const rewardTick=writable(0);
export function resetRewards(){cache.setScope(null);}
export function rewardsChanged(){cache.invalidate('wallet');rewardTick.update(x=>x+1);}
export function readRewards(force=false){
 const owner=get(me)?.id;if(!owner)return Promise.reject(Error('Session unavailable'));
 cache.setScope(owner);if(force)cache.invalidate('wallet');
 return cache.read('wallet',()=>rpc('dtf_rewards_my_snapshot'));
}
