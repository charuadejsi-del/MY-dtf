// Worker Cloudflare Pages : catalogue mis en cache au plus près du client, pages produits lisibles
// par les moteurs de recherche, plan du site, en-têtes de sécurité. Aucun secret, clé publique seulement.
import {SUPABASE,KEY,SITE} from '../src/js/config.js';
import {productFromPath,productPath,photoUrl,priceLabel} from '../src/js/lib/shop.js';
import {esc} from '../src/js/lib/html.js';

const CSP=["default-src 'none'","script-src 'self'","style-src 'self'","font-src 'self'","img-src 'self' data: "+SUPABASE,"connect-src 'self' "+SUPABASE,"manifest-src 'self'","form-action 'self'","base-uri 'none'","frame-ancestors 'none'","upgrade-insecure-requests"].join('; ');
const SECURE={'Content-Security-Policy':CSP,'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'strict-origin-when-cross-origin','Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=()','Strict-Transport-Security':'max-age=31536000','Cross-Origin-Opener-Policy':'same-origin'};
const FRESH=60,STALE=86400;
const PUBLIC=['id','sku','title','description','category','unit','sale_price','photo_path','featured','gallery','colors','sizes'];
const LISTS=['gallery','colors','sizes'];
const publicValue=(k,v)=>LISTS.includes(k)?(Array.isArray(v)?v.filter(x=>typeof x==='string'):[]):k==='featured'?v===true:v??(k==='photo_path'?null:'');

let flight=null;
async function load(env){
  const r=await fetch((env.SUPABASE_URL||SUPABASE)+'/rest/v1/rpc/authentic_shop_catalog',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+KEY,'Content-Type':'application/json'},body:'{}'});
  if(!r.ok)throw Error('catalogue '+r.status);
  const a=await r.json();
  if(!Array.isArray(a))throw Error('catalogue');
  // Liste blanche : même si la fonction SQL évolue, aucun coût interne ne peut sortir d'ici.
  return a.map(p=>Object.fromEntries(PUBLIC.map(k=>[k,publicValue(k,p[k])])));
}
async function catalog(env,ctx){
  const cache=caches.default,key=new Request(SITE+'/__catalog-v4');
  const hit=await cache.match(key).catch(()=>null);
  const age=hit?(Date.now()-Number(hit.headers.get('X-At')))/1000:Infinity;
  if(age<FRESH)return {list:await hit.json(),from:'HIT'};
  try{
    const list=await (flight||=load(env).finally(()=>{flight=null}));
    ctx.waitUntil(cache.put(key,new Response(JSON.stringify(list),{headers:{'Content-Type':'application/json','Cache-Control':'public, max-age='+STALE,'X-At':String(Date.now())}})).catch(()=>{}));
    return {list,from:'MISS'};
  }catch(e){if(hit)return {list:await hit.json(),from:'STALE'};throw e}
}
const PAGES={
 '/boutique':['Boutique — AUTHENTIC','Coffrets, boîtes, rubans, étiquettes et sacs personnalisés AUTHENTIC, avec prix en dinars algériens.',true],
 '/personnaliser':['Composer un coffret — AUTHENTIC','Choisissez le velours, le marquage, le ruban et les dimensions de votre coffret personnalisé.',true],
 '/favoris':['Mes favoris — AUTHENTIC','',false],'/compte':['Mon compte — AUTHENTIC','',false],'/commande':['Ma commande — AUTHENTIC','',false]};
const text=(s,n)=>{s=String(s||'').replace(/\s+/g,' ').trim();return s.length>n?s.slice(0,n-1)+'…':s};
const json=o=>JSON.stringify(o).replace(/</g,'\\u003c');

export default {
  async fetch(req,env,ctx){
    const url=new URL(req.url),path=url.pathname.replace(/(.)\/$/,'$1');
    if(!['GET','HEAD'].includes(req.method))return new Response('Méthode non autorisée',{status:405,headers:{Allow:'GET, HEAD',...SECURE}});
    if(path==='/api/catalog'){
      try{const c=await catalog(env,ctx);return Response.json(c.list,{headers:{...SECURE,'Cache-Control':'public, max-age=30, stale-while-revalidate=120','X-Catalog':c.from}})}
      catch{return Response.json({error:'indisponible'},{status:503,headers:{...SECURE,'Cache-Control':'no-store','Retry-After':'10'}})}
    }
    if(path==='/robots.txt')return new Response(`User-agent: *\nAllow: /\nDisallow: /compte\nDisallow: /commande\nDisallow: /favoris\nDisallow: /api/\n\nSitemap: ${SITE}/sitemap.xml\n`,{headers:{'Content-Type':'text/plain; charset=utf-8',...SECURE}});
    if(path==='/sitemap.xml'){
      const list=await catalog(env,ctx).then(c=>c.list,()=>[]);
      const u=[['/'],['/boutique'],['/personnaliser'],...list.map(p=>[productPath(p),p.photo_path])];
      return new Response('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">'+u.map(([l,i])=>`<url><loc>${SITE+esc(l)}</loc>${i?`<image:image><image:loc>${esc(photoUrl(i))}</image:loc></image:image>`:''}</url>`).join('')+'</urlset>',{headers:{'Content-Type':'application/xml; charset=utf-8','Cache-Control':'public, max-age=600',...SECURE}});
    }
    if(/\.[a-z0-9]{2,5}$/i.test(path))return new Response('Introuvable',{status:404,headers:SECURE});

    let status=200,page=PAGES[path],p=null;
    if(path.startsWith('/produit/')){
      const list=await catalog(env,ctx).then(c=>c.list,()=>null);
      p=list&&productFromPath(path,list);
      if(list&&!p)status=404;
      page=p?[p.title+' — AUTHENTIC',text(p.description||p.title+', création personnalisée AUTHENTIC.',155),true]:[status===404?'Création introuvable — AUTHENTIC':'AUTHENTIC','',false];
    }else if(!page&&path!=='/'){status=404;page=['Page introuvable — AUTHENTIC','',false]}

    const base=await env.ASSETS.fetch(new Request(new URL('/',url),{headers:{Accept:'text/html'}}));
    const headers=new Headers({'Content-Type':'text/html; charset=utf-8','Cache-Control':'public, max-age=0, must-revalidate',...SECURE});
    if(url.hostname!==new URL(SITE).hostname)headers.set('X-Robots-Tag','noindex');
    if(!page)return new Response(base.body,{status,headers});
    const [title,desc,index]=page,canon=SITE+(p?productPath(p):path),img=p?.photo_path?photoUrl(p.photo_path):null;
    if(!index)headers.set('X-Robots-Tag','noindex');
    const set=(a,v)=>({element(e){v?e.setAttribute(a,v):e.remove()}});
    let rw=new HTMLRewriter()
      .on('html',set('data-route','page')).on('title',{element(e){e.setInnerContent(title)}})
      .on('meta[name="description"]',{element(e){e.setAttribute('content',desc||title)}}).on('meta[property="og:title"]',set('content',title)).on('meta[property="og:description"]',set('content',desc||title))
      .on('link[rel="canonical"]',set('href',canon)).on('meta[property="og:url"]',set('content',canon));
    if(p){
      const ld={'@context':'https://schema.org','@type':'Product',name:p.title,sku:p.sku,category:p.category,brand:{'@type':'Brand',name:'AUTHENTIC'},url:canon};
      if(p.description)ld.description=text(p.description,5000);
      if(img)ld.image=[img];
      if(Number(p.sale_price)>0)ld.offers={'@type':'Offer',price:Number(p.sale_price),priceCurrency:'DZD',availability:'https://schema.org/MadeToOrder',url:canon};
      rw=rw.on('meta[property="og:type"]',set('content','product')).on('script[type="application/ld+json"]',{element(e){e.setInnerContent(json(ld),{html:true})}})
        .on('#view',{element(e){e.setInnerContent(`<div class="wrap page"><div class="pdp"><div class="pdp-g"><span class="ph${img?'':' nophoto'}">${img?`<img src="${esc(img)}" alt="${esc(p.title)}" width="600" height="600" fetchpriority="high">`:''}</span></div><div class="pdp-i"><h1>${esc(p.title)}</h1><p class="price">${esc(priceLabel(p))}</p><p class="desc">${esc(p.description)}</p></div></div></div>`,{html:true})}});
      if(img)rw=rw.on('meta[property="og:image"]',set('content',img));
    }
    return rw.transform(new Response(base.body,{status,headers}));
  }
};
