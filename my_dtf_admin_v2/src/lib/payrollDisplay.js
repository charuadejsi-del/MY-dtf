// Presentation only: never calculate or change payroll amounts.
export const WEEKDAYS=['السبت','الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة'];
const COLORS=['#2FA463','#5B9DF9','#A78BFA','#FB923C','#2DD4BF','#F472B6','#FBBF24','#818CF8'];
export const initials=name=>String(name||'').trim().split(/\s+/).filter(Boolean).slice(0,2).map(v=>Array.from(v)[0]).join('').toUpperCase()||'؟';
export function avatarColor(id){let h=0;for(const c of String(id??''))h=(Math.imul(h,31)+c.codePointAt(0))>>>0;return COLORS[h%COLORS.length];}
export function heatLevel(line){if(!line)return 0;if(line.review)return 'review';const n=Number(line.minutes);return !Number.isFinite(n)||n<=0?0:n<=120?1:n<=240?2:n<=480?3:4;}
export function monthCalendars(preview,today){
 if(!preview?.from||!preview?.to||preview.from>preview.to)return [];
 const start=new Date(preview.from+'T00:00:00Z'),end=new Date(preview.to+'T00:00:00Z');
 if(!Number.isFinite(+start)||!Number.isFinite(+end)||(end-start)/86400000>61)return [];
 const lookup=new Map((preview.lines||[]).map(line=>[line.date,line])),months=[];
 for(let month=new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth(),1));month<=end;month.setUTCMonth(month.getUTCMonth()+1)){
  const key=month.toISOString().slice(0,7),cells=Array.from({length:(month.getUTCDay()+1)%7},()=>null);
  for(let day=new Date(month);day.getUTCMonth()===month.getUTCMonth();day.setUTCDate(day.getUTCDate()+1)){
   const date=day.toISOString().slice(0,10),line=lookup.get(date),outside=date<preview.from||date>preview.to,future=date>today;
   cells.push({date,number:day.getUTCDate(),line,level:heatLevel(line),outside,future,disabled:!!preview.locked||outside||future});
  }
  while(cells.length%7)cells.push(null);
  months.push({key,cells});
 }
 return months;
}
export function periodMinutes(worker,preview,batch,from,to){
 const valid=v=>v&&v.workerId===worker&&v.from===from&&v.to===to&&v.minutes!=null&&Number.isFinite(Number(v.minutes));
 if(valid(preview))return Number(preview.minutes);
 const v=(batch||[]).find(x=>x.worker?.id===worker)?.preview;
 return valid(v)?Number(v.minutes):null;
}
export function machineNumbers(worker,board){return [...new Set((board||[]).filter(m=>m.assigned_operator_id===worker&&!m.live_error).map(m=>m.number??m.machine_number??m.printexp_id).filter(v=>v!=null&&String(v).trim()!==''&&/^\d+$/.test(String(v))).map(String))];}
