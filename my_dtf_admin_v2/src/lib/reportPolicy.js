// Local polling remains unchanged. Send state transitions and all durable runs immediately;
// live-only repeats are bounded well below the 45-second server freshness threshold.
export function liveSignature(rows){return JSON.stringify((rows||[]).map(x=>[x.printer_key,x.source,x.connection,x.activity,x.job_name,x.live_run_key,x.reader_diagnostic,x.live_quality]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));}
export function shouldReport(body,last,now){if(body.runs?.length)return true;if(!body.live?.length)return false;if(!last||liveSignature(body.live)!==last.signature)return true;const active=body.live.some(x=>['printing','paused'].includes(x.activity));return now-last.at>=(active?9000:12000);}
export function nextReportRetry(failures,random=Math.random()){return Math.min(120000,8000*2**Math.min(4,Math.max(0,failures)))+Math.floor(random*3000);}
