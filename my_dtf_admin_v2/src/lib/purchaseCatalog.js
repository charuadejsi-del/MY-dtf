// Service-specific raw material codes; no assumed supplier compatibility or prices.
export const materials=[
{id:'dtf-film',service:'dtf',name:'فيلم DTF',kind:'film',unit:'رولو',measure:'م'},
{id:'dtf-ink',service:'dtf',name:'حبر DTF',kind:'ink',unit:'قارورة',measure:'لتر'},
{id:'dtf-powder',service:'dtf',name:'بودرة DTF',kind:'powder',unit:'كيس',measure:'كغ'},
{id:'uv-a',service:'uvdtf',name:'فيلم UV DTF A',kind:'film',unit:'رولو',measure:'م'},
{id:'uv-b',service:'uvdtf',name:'فيلم UV DTF B',kind:'film',unit:'رولو',measure:'م'},
{id:'uv-ink',service:'uvdtf',name:'حبر UV DTF',kind:'ink',unit:'قارورة',measure:'لتر'},
{id:'uv-varnish',service:'uvdtf',name:'ورنيش UV',kind:'other',unit:'قارورة',measure:'لتر'},
{id:'tpu-film',service:'uvtpu',name:'فيلم TPU الرئيسي',kind:'film',unit:'رولو',measure:'م'},
{id:'tpu-b',service:'uvtpu',name:'فيلم TPU B (إن استُعمل)',kind:'film',unit:'رولو',measure:'م'},
{id:'tpu-ink',service:'uvtpu',name:'حبر TPU',kind:'ink',unit:'قارورة',measure:'لتر'},
{id:'tpu-varnish',service:'uvtpu',name:'ورنيش TPU (إن استُعمل)',kind:'other',unit:'قارورة',measure:'لتر'},
{id:'sub-paper',service:'sublimation8ib',name:'ورق Sublimation',kind:'film',unit:'رولو',measure:'م'},
{id:'sub-ink',service:'sublimation8ib',name:'حبر Sublimation',kind:'ink',unit:'قارورة',measure:'لتر'}];
export const services=[['dtf','DTF'],['uvdtf','UV DTF'],['uvtpu','UV DTF TPU'],['sublimation8ib','Sublimation']];
export function summary(count,pack,price,method,partial){
 const valid=[count,pack,price].every(x=>Number.isFinite(+x)&&+x>0)&&Number.isInteger(+count);
 const total=valid?Math.round(+count*+price*100)/100:0;
 const paid=method==='credit'||method==='cheque'?0:method==='partial'?Math.round(+partial*100)/100:total;
 return {valid:valid&&Number.isFinite(paid)&&paid>=0&&paid<=total&&(method!=='partial'||paid>0&&paid<total),quantity:valid?+count*+pack:0,total,paid,due:total-paid};
}

export const primaryRolls={dtf:'dtf-film',uvdtf:'uv-a',uvtpu:'tpu-film',sublimation8ib:'sub-paper'};
