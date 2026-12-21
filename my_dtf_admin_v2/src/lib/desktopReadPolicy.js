// Desktop renderer only; collector, slip worker, relay and mutations never use this.
export const desktopReads=()=>typeof window!=='undefined'&&!!window.mydtfCollector;
export function dashboardScope(section){
 return ({recent:'orders',pipeline:'orders',attendance:'attendance',conversations:'chat',stock:'stock',activity:'activity'})[section];
}
export function desktopReadAge(section,healthy){
 if(!healthy)return 0;
 return section==='attendance'||section==='stock'||section==='activity'?60000:30000;
}
// Preserve unknown telemetry: do not infer that a disconnected or stale machine is idle.
export function unlinkedMode(states){
 if(states.some(s=>s==='printing'||s==='paused'))return 'active';
 if(!states.length||states.some(s=>['unknown','stale','unavailable'].includes(s)))return 'unknown';
 return 'idle';
}
