// My DTF — gros fichiers (fichiers prêts à imprimer) dans Cloudflare R2.
// Envoi en plusieurs morceaux (multipart) et téléchargement réservé aux personnes qui voient la commande.
// L'identité est vérifiée avec le jeton de session Supabase de l'utilisateur.
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, apikey',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Expose-Headers': 'content-disposition, content-length',
};
const json = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'content-type': 'application/json' } });
const MAX = 2 * 1024 ** 3; // 2 Go par fichier

async function currentUser(env, token) {
  if (!token) return null;
  const r = await fetch(env.SUPABASE_URL + '/auth/v1/user', { headers: { apikey: env.SUPABASE_ANON, Authorization: 'Bearer ' + token } });
  return r.ok ? r.json() : null;
}
const rest = (env, token, path, init = {}) => fetch(env.SUPABASE_URL + '/rest/v1/' + path, {
  ...init, headers: { apikey: env.SUPABASE_ANON, Authorization: 'Bearer ' + token, 'content-type': 'application/json', ...(init.headers || {}) },
});

async function manualAllowed(env,token,draft) {
  const r=await rest(env,token,'rpc/dtf_manual_can_upload',{method:'POST',body:JSON.stringify({p_draft:draft})});
  return r.ok && (await r.json())===true;
}
async function registerManual(env, token, user, key) {
  const draft=key.split('/')[1];
  if(!key.startsWith(user.id+'/') || !await manualAllowed(env,token,draft)) return json({error:'غير مسموح'},403);
  const obj=await env.FILES.head(key);
  if(!obj || obj.customMetadata?.manual!=='yes') return json({error:'الملف غير موجود'},404);
  const secret=env.SUPABASE_SERVICE_ROLE_KEY;
  // Sans clé service sur le Worker : enregistrement avec le jeton du comptoir (RPC qui vérifie auth.uid(), le rôle et le brouillon).
  const r=secret
    ? await fetch(env.SUPABASE_URL+'/rest/v1/rpc/dtf_manual_register_file',{
        method:'POST',headers:{apikey:secret,Authorization:'Bearer '+secret,'content-type':'application/json'},
        body:JSON.stringify({p_actor:user.id,p_draft:draft,p_key:key,p_name:obj.customMetadata.name||'file',p_size:obj.size})})
    : await rest(env,token,'rpc/dtf_manual_register_file_mine',{method:'POST',
        body:JSON.stringify({p_draft:draft,p_key:key,p_name:obj.customMetadata.name||'file',p_size:obj.size})});
  if(!r.ok)return json({error:'تعذر تسجيل الملف؛ أعد المحاولة'},502);
  return json({key,size:obj.size});
}
export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    const url = new URL(req.url);
    const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '') || url.searchParams.get('t') || '';
    try {
      const u = await currentUser(env, token);
      if (!u?.id) return json({ error: 'غير مسجّل — أعد الدخول' }, 401);

      if (url.pathname === '/upload/create' && req.method === 'POST') {
        const b = await req.json();
        const order = String(b.order_id || '');
        if (!/^[0-9a-f-]{36}$/i.test(order)) return json({ error: 'طلبية غير صالحة' }, 400);
        if (!(b.size > 0) || b.size > MAX) return json({ error: 'حجم الملف غير مقبول (الحد 2 جيغا)' }, 400);
        if(b.manual===true) {
          if(!await manualAllowed(env,token,order))return json({error:'مسودة غير متاحة'},403);
        } else {
          const r = await rest(env, token, `dtf_orders?id=eq.${order}&select=id,client_id,status`);
          const rows = r.ok ? await r.json() : [];
          if (!rows[0] || rows[0].client_id !== u.id || rows[0].status !== 'new') return json({ error: 'الطلبية غير متاحة للرفع' }, 403);
        }
        // Offre gratuite : R2 n'est qu'un relais vers le PC de l'atelier ; au-delà de 9 Go en attente, on refuse poliment.
        const cap = await rest(env, token, 'rpc/dtf_r2_can_accept', { method: 'POST', body: JSON.stringify({ p_size: Math.round(b.size) }) });
        if (cap.ok && (await cap.json()) === false) return json({ error: 'الورشة تستقبل ملفات كثيرة الآن — أعد المحاولة بعد قليل أو أرسل الملف عبر الدردشة' }, 413);
        const safe = String(b.name || 'file').replace(/[^A-Za-z0-9._-]/g, '_').slice(-120);
        const key = `${u.id}/${order}/${crypto.randomUUID()}_${safe}`;
        const mp = await env.FILES.createMultipartUpload(key, {
          httpMetadata: { contentType: b.type || 'application/octet-stream' },
          customMetadata: { name: String(b.name || safe).slice(0, 200), manual: b.manual===true?'yes':'no' },
        });
        return json({ key, uploadId: mp.uploadId });
      }

      if (url.pathname === '/upload/part' && req.method === 'PUT') {
        const key = url.searchParams.get('key') || '', id = url.searchParams.get('uploadId') || '', n = +url.searchParams.get('part');
        if (!key.startsWith(u.id + '/') || !(n >= 1 && n <= 10000)) return json({ error: 'غير مسموح' }, 403);
        const part = await env.FILES.resumeMultipartUpload(key, id).uploadPart(n, await req.arrayBuffer());
        return json({ partNumber: part.partNumber, etag: part.etag });
      }

      if (url.pathname === '/upload/complete' && req.method === 'POST') {
        const b = await req.json();
        if (!String(b.key || '').startsWith(u.id + '/')) return json({ error: 'غير مسموح' }, 403);
        if(b.manual===true && !await manualAllowed(env,token,b.key.split('/')[1]))return json({error:'غير مسموح'},403);
        const obj = await env.FILES.resumeMultipartUpload(b.key, b.uploadId).complete(b.parts || []);
        if(b.manual===true)return registerManual(env,token,u,obj.key);
        return json({ key: obj.key, size: obj.size });
      }

      if(url.pathname==='/manual/register' && req.method==='POST'){
        const b=await req.json();return registerManual(env,token,u,String(b.key||''));
      }
      if(url.pathname==='/upload/abort' && req.method==='POST'){
        const b=await req.json();if(!String(b.key||'').startsWith(u.id+'/'))return json({error:'غير مسموح'},403);
        await env.FILES.resumeMultipartUpload(b.key,b.uploadId).abort();return json({ok:true});
      }
      if (url.pathname === '/file' && req.method === 'GET') {
        const key = url.searchParams.get('key') || '';
        const ticket=url.searchParams.get('ticket')||'';
        if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ticket))return json({error:'التنزيل اليدوي من برنامج Windows فقط'},403);
        const r=await rest(env,token,'rpc/dtf_download_allowed',{method:'POST',body:JSON.stringify({p_key:key,p_ticket:ticket})});
        if(!r.ok||(await r.json())!==true)return json({error:'الملف محجوز أو تم تحميله مسبقاً'},403);
        const obj = await env.FILES.get(key);
        if (!obj) return json({ error: 'الملف غير موجود' }, 404);
        // Nom demandé par l'atelier (« MD125 Fares pro.tif ») pour que PrintExp reconnaisse la commande.
        const asked = (url.searchParams.get('n') || '').replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180);
        const name = asked || obj.customMetadata?.name || key.split('/').pop();
        return new Response(obj.body, { headers: {
          ...CORS, 'content-type': obj.httpMetadata?.contentType || 'application/octet-stream', 'content-length': String(obj.size), 'cache-control':'private, no-store',
          'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
        } });
      }
      // Suppression après rapatriement sur le PC de l'atelier (vérifié en base : relay_state = 'done').
      if (url.pathname === '/file' && req.method === 'DELETE') {
        const key = url.searchParams.get('key') || '';
        const ok = await rest(env, token, 'rpc/dtf_r2_can_delete', { method: 'POST', body: JSON.stringify({ p_key: key }) });
        if (!ok.ok || (await ok.json()) !== true) return json({ error: 'غير مسموح' }, 403);
        await env.FILES.delete(key);
        const marked=await rest(env,token,'rpc/dtf_r2_mark_deleted',{method:'POST',body:JSON.stringify({p_key:key})});
        if(!marked.ok)return json({error:'تعذر تأكيد الحذف — أعد المحاولة'},502);
        return json({ ok: true });
      }
      return json({ error: 'غير موجود' }, 404);
    } catch (e) {
      return json({ error: String(e?.message || e) }, 500);
    }
  },
};
