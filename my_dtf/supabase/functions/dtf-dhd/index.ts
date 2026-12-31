// My DTF — livraison : plateforme EcoTrack (Expedia Chrono, DHD…) et Yalidine (API REST propre).
// Les jetons restent ici, côté serveur (secrets EXPEDIA_TOKEN, DHD_TOKEN). Appelé par le site admin
// (admin / gérant) ou par la tâche planifiée (en-tête x-cron-key).
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

const url = Deno.env.get("SUPABASE_URL")!;
const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
type Carrier = { key: string; name: string; secret: string; token: string; hosts: string[]; host: string };
const CARRIERS: Record<string, Carrier> = {
  expedia: { key: "expedia", name: "Expedia", secret: "EXPEDIA_TOKEN", token: Deno.env.get("EXPEDIA_TOKEN") || "", host: "",
    hosts: [Deno.env.get("EXPEDIA_URL"), "https://expediachrono.ecotrack.dz"].filter(Boolean) as string[] },
  dhd: { key: "dhd", name: "DHD", secret: "DHD_TOKEN", token: Deno.env.get("DHD_TOKEN") || "", host: "",
    hosts: [Deno.env.get("DHD_URL"), "https://platform.dhd-dz.com", "https://dhd.ecotrack.dz"].filter(Boolean) as string[] },
};
const isYal = (k: unknown) => k === "yalidine" || k === "Yalidine";
const byName = (name: string) => Object.values(CARRIERS).find(c => c.name === name || c.key === name);
function carrierOf(k: string): Carrier { const c = CARRIERS[k] || byName(k); if (!c) throw new Error("شركة توصيل غير معروفة: " + k); return c; }

// ---------- appels EcoTrack ----------
async function eco(c: Carrier, method: string, path: string, params: Record<string, unknown> = {}, raw = false) {
  if (!c.token) throw new Error(`مفتاح ${c.name} غير مضاف بعد في Supabase (${c.secret})`);
  const TOKEN = c.token; let host = c.host; const HOSTS = c.hosts;
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v == null || v === "") continue;
    if (Array.isArray(v)) v.forEach(x => qs.append(k + "[]", String(x))); else qs.set(k, String(v));
  }
  const tries = host ? [host] : HOSTS;
  let last: unknown = null;
  for (const h of tries) {
    try {
      const r = await fetch(`${h}/api/v1/${path}${qs.toString() ? "?" + qs.toString() : ""}`, { method, headers: { Authorization: `Bearer ${TOKEN}`, Accept: "application/json" } });
      if (r.status === 404 && !host && tries.length > 1) { last = new Error(`404 ${h}`); continue; }
      host = h; c.host = h;
      if (raw) { if (!r.ok) throw new Error(`${c.name} ${r.status}: ${(await r.text()).slice(0, 200)}`); return new Uint8Array(await r.arrayBuffer()); }
      const t = await r.text(); let b: any; try { b = JSON.parse(t); } catch { b = t; }
      if (typeof b === "string" && b.trim().startsWith("<") && tries.length > 1 && h !== tries[tries.length - 1]) { host = ""; c.host = ""; last = new Error(`HTML ${h}`); continue; }
      if (r.status === 401 || r.status === 403) throw new Error(`مفتاح ${c.name} مرفوض — تحقق منه أو اطلب منهم تفعيل الـ API`);
      if (r.status === 429) throw new Error(`طلبات كثيرة على ${c.name} — أعد المحاولة بعد دقيقة`);
      if (!r.ok) throw new Error(errText(b) || `${c.name} ${r.status}`);
      return b;
    } catch (e) { last = e; if (host) throw e; }
  }
  throw last instanceof Error ? last : new Error("تعذّر الاتصال بـ " + c.name);
}
function errText(b: any): string {
  if (!b || typeof b !== "object") return typeof b === "string" ? b.slice(0, 200) : "";
  if (b.errors && typeof b.errors === "object") return Object.entries(b.errors).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join("، ") : v}`).join(" | ");
  return b.message || b.error || "";
}
const okRes = (b: any) => b && (b.success === true || b.success === 1 || b.success === "true" || b.success === "1");
const rows = (b: any): any[] => Array.isArray(b) ? b : b && typeof b === "object" ? (Array.isArray(b.data) ? b.data : Object.values(b).filter(x => x && typeof x === "object")) : [];
const n = (x: unknown) => { const v = parseFloat(String(x ?? "").replace(",", ".")); return isFinite(v) ? v : null; };

// ---------- statuts ----------
const fold = (s: string) => (s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[_-]/g, " ").replace(/\s+/g, " ").trim();
const EXACT: Record<string, string> = {
  "order information received by carrier": "created", "notification on order": "created", "en preparation": "created", "en preparation stock": "created",
  "prete a expedier": "pending", "en ramassage": "pending", "picked": "picked", "accepted by carrier": "picked", "vers hub": "transit", "en hub": "hub",
  "vers wilaya": "transit", "dispatched to driver": "out", "en livraison": "out", "attempt delivery": "attempt", "suspendu": "hold",
  "livred": "delivered", "livre": "delivered", "encaissed": "delivered", "payed": "delivered", "livre non encaisse": "delivered",
  "encaisse non paye": "delivered", "paiements prets": "paid", "paye et archive": "paid", "return asked": "returned",
  "return in transit": "returned", "return received": "returned", "retour chez livreur": "returned", "retour transit entrepot": "returned",
  "retour en traitement": "returned", "retour recu": "returned", "retour archive": "returned", "annule": "cancelled",
  // Yalidine
  "pas encore expedie": "created", "a verifier": "created", "pas encore ramasse": "pending", "en passation": "pending", "ramasse": "picked",
  "bloque": "hold", "debloque": "transit", "transfert": "transit", "expedie": "transit", "centre": "hub", "en localisation": "transit",
  "en transit": "transit", "recu a wilaya": "hub", "en attente du client": "hold", "pret pour livreur": "hub", "sorti en livraison": "out",
  "en attente": "hold", "en alerte": "hold", "alerte resolue": "transit", "tentative echouee": "attempt", "echec livraison": "returned",
  "retour vers centre": "returned", "retourne au centre": "returned", "retour transfert": "returned", "retour groupe": "returned",
  "retour a retirer": "returned", "retour vers vendeur": "returned", "retourne au vendeur": "returned", "echange echoue": "returned",
};
function norm(raw: string): string {
  const f = fold(raw); if (!f) return "unknown"; if (EXACT[f]) return EXACT[f];
  const has = (...w: string[]) => w.some(x => f.includes(x));
  if (has("retour", "return", "echec", "failed")) return "returned";
  if (has("annul", "cancel")) return "cancelled";
  if (has("paye", "encaiss", "payed") && !has("non")) return "paid";
  if (has("livre", "delivered")) return has("en livraison", "sorti") ? "out" : "delivered";
  if (has("tentative", "attempt", "sans reponse")) return "attempt";
  if (has("en livraison", "sorti", "driver")) return "out";
  if (has("suspend", "reporte", "attente", "hold")) return "hold";
  if (has("hub", "centre", "agence", "bureau", "desk")) return "hub";
  if (has("transit", "expedie", "vers")) return "transit";
  if (has("ramass", "picked", "collect")) return "picked";
  return "created";
}


// ---------- Yalidine (API REST propre, clés saisies dans le site ou secrets YALIDINE_API_ID / YALIDINE_API_TOKEN) ----------
const YAL = "https://api.yalidine.app/v1/";
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
let yalKeyCache: { id: string; token: string } | null = null;
async function yalKeys(db: any) {
  if (yalKeyCache) return yalKeyCache;
  let id = Deno.env.get("YALIDINE_API_ID") || "", token = Deno.env.get("YALIDINE_API_TOKEN") || "";
  if (!id || !token) {
    const { data } = await db.from("dtf_ship_keys").select("api_id,api_token").eq("carrier", "yalidine").maybeSingle();
    id = data?.api_id || ""; token = data?.api_token || "";
  }
  const k = { id, token };
  if (id && token) yalKeyCache = k;
  return k;
}
async function yal(db: any, method: string, path: string, params: Record<string, unknown> = {}, body?: unknown): Promise<any> {
  const k = await yalKeys(db);
  if (!k.id || !k.token) throw new Error("مفتاحا ياليدين غير مضافين — أضفهما في الإعدادات ← التوصيل");
  const qs = new URLSearchParams();
  for (const [key, v] of Object.entries(params)) if (v != null && v !== "") qs.set(key, Array.isArray(v) ? v.join(",") : String(v));
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch(YAL + path + (qs.toString() ? "?" + qs.toString() : ""), {
      method, headers: { "X-API-ID": k.id, "X-API-TOKEN": k.token, "Content-Type": "application/json", Accept: "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (r.status === 429) { const w = Math.min(+(r.headers.get("Retry-After") || 5), 30); await sleep(w * 1000); continue; }
    const t = await r.text(); let b: any; try { b = JSON.parse(t); } catch { b = t; }
    if (r.status === 401 || r.status === 403) throw Object.assign(new Error("مفتاحا ياليدين مرفوضان — تحقق منهما في حسابك على ياليدين"), { status: r.status });
    if (!r.ok) throw Object.assign(new Error("ياليدين " + r.status + ": " + (errText(b) || (b?.error?.message) || String(t).slice(0, 200))), { status: r.status });
    return b;
  }
  throw new Error("طلبات كثيرة على ياليدين — أعد المحاولة بعد دقيقة");
}
async function yalAll(db: any, path: string, params: Record<string, unknown> = {}) {
  const out: any[] = [];
  for (let page = 1; page < 30; page++) {
    const b = await yal(db, "GET", path, { ...params, page, page_size: 1000 });
    out.push(...(Array.isArray(b?.data) ? b.data : []));
    if (!b?.has_more) break;
  }
  return out;
}
async function yalWilayaName(db: any, code: number): Promise<string> {
  const { data } = await db.from("dtf_ship_rates").select("name").eq("wilaya_code", code).maybeSingle();
  if (data?.name) return data.name;
  const w = await yal(db, "GET", "wilayas/" + code);
  return w?.name || w?.data?.[0]?.name || "";
}

async function yalSync(db: any) {
  const { data: cfg } = await db.from("dtf_ship_config").select("yalidine_from").eq("id", 1).maybeSingle();
  const wil = (await yalAll(db, "wilayas")).filter((w: any) => w.is_deliverable !== 0 && w.is_deliverable !== false);
  const fromName = fold(cfg?.yalidine_from || "Alger");
  const from = wil.find((w: any) => fold(w.name) === fromName) || wil.find((w: any) => w.id === 16);
  if (!from) throw new Error("ولاية الإرسال غير موجودة عند ياليدين: " + (cfg?.yalidine_from || "Alger"));
  await sleep(1300);
  const coms = await yalAll(db, "communes"); await sleep(1300);
  const centers = await yalAll(db, "centers"); await sleep(1300);
  const comById = new Map<number, any>(coms.map((c: any) => [c.id, c]));
  const fee = new Map<number, any>();
  const rates: any[] = [];
  for (const w of wil) {
    let f: any;
    try { f = await yal(db, "GET", "fees", { from_wilaya_id: from.id, to_wilaya_id: w.id }); } catch (_) { f = null; }
    await sleep(1150);
    const per = f?.per_commune ? Object.values(f.per_commune) as any[] : [];
    for (const p of per) fee.set(+p.commune_id, p);
    const homes = per.map((p: any) => n(p.express_home)).filter((x): x is number => x != null && x > 0);
    const desks = per.map((p: any) => n(p.express_desk)).filter((x): x is number => x != null && x > 0);
    rates.push({ wilaya_code: w.id, name: w.name, home: homes.length ? Math.min(...homes) : null, desk: desks.length ? Math.min(...desks) : null,
      retour: n(f?.retour_fee), carrier: "yalidine", updated_at: new Date().toISOString() });
  }
  const communes = coms.filter((c: any) => c.is_deliverable !== 0 && c.is_deliverable !== false).map((c: any) => {
    const p = fee.get(+c.id);
    return { wilaya_code: c.wilaya_id, name: String(c.name).trim(), has_desk: !!+c.has_stop_desk, code_postal: null, carrier: "yalidine",
      commune_id: c.id, home: n(p?.express_home), desk: +c.has_stop_desk ? n(p?.express_desk) : null };
  });
  const uniq = [...new Map(communes.map((x: any) => [x.wilaya_code + "|" + x.name, x])).values()];
  if (rates.length) {
    const { error } = await db.from("dtf_ship_rates").upsert(rates); if (error) throw error;
    await db.from("dtf_ship_rates").delete().not("wilaya_code", "in", `(${rates.map((r: any) => r.wilaya_code).join(",")})`);
  }
  if (uniq.length) {
    await db.from("dtf_ship_communes").delete().or("carrier.is.null,carrier.neq.yalidine");
    for (let i = 0; i < uniq.length; i += 500) { const { error } = await db.from("dtf_ship_communes").upsert(uniq.slice(i, i + 500)); if (error) throw error; }
  }
  const cen = centers.map((c: any) => ({ center_id: c.center_id, name: c.name, address: c.address || null,
    commune_name: c.commune_name || comById.get(c.commune_id)?.name || null, wilaya_code: c.wilaya_id, carrier: "yalidine", updated_at: new Date().toISOString() }));
  if (cen.length) {
    await db.from("dtf_ship_centers").delete().not("center_id", "in", `(${cen.map((c: any) => c.center_id).join(",")})`);
    const { error } = await db.from("dtf_ship_centers").upsert(cen); if (error) throw error;
  }
  await db.from("dtf_ship_config").update({ last_sync: new Date().toISOString(), last_error: null }).eq("id", 1);
  return { carrier: "Yalidine", rates: rates.length, communes: uniq.length, centers: cen.length, from: from.name };
}

// Référence lisible sur le bordereau : « MD110 » ou « MD110-111-112 » (raccourcie si le colis contient beaucoup de commandes).
export function parcelRef(codes: (string | number)[]): string {
  const full = "MD" + codes.join("-");
  return full.length <= 45 ? full : `MD${codes[0]}-x${codes.length}`;
}
async function yalCreate(db: any, b: any) {
  const ids: string[] = b.orders?.length ? b.orders : [b.order_id];
  const { data: o, error } = await db.from("dtf_orders").select("*").eq("id", ids[0]).maybeSingle();
  if (error) throw error; if (!o) throw new Error("الطلبية غير موجودة");
  if (o.tracking_number) throw new Error("هذه الطلبية أُرسلت من قبل — رقم التتبع " + o.tracking_number);
  const { data: cfg } = await db.from("dtf_ship_config").select("yalidine_from").eq("id", 1).maybeSingle();
  const desk = !!b.stop_desk, credit = b.credit === true;
  const phone = String(b.phone || "").replace(/\D/g, "").replace(/^213/, "0").replace(/^([5-7]\d{8})$/, "0$1");
  if (!/^0\d{8,9}$/.test(phone)) throw new Error("رقم الهاتف غير صحيح (يبدأ بـ 0 ثم 9 أرقام)");
  if (!b.wilaya_code) throw new Error("اختر الولاية");
  let communeName = String(b.commune || "").trim(), address = String(b.address || "").trim(), center: any = null;
  if (desk) {
    if (!b.center_id) throw new Error("اختر مكتب ياليدين");
    const { data } = await db.from("dtf_ship_centers").select("*").eq("center_id", b.center_id).maybeSingle();
    center = data; if (!center) throw new Error("المكتب غير موجود — أعد مزامنة ياليدين");
    communeName = center.commune_name || communeName; address = address || center.address || center.name;
  }
  if (!communeName) throw new Error("اختر البلدية");
  const full = String(b.name || "").trim().replace(/\s+/g, " ");
  if (!full) throw new Error("اكتب اسم المستلم");
  const parts = full.split(" "); const firstname = parts[0]; const familyname = parts.slice(1).join(" ") || parts[0];
  const { data: st } = await db.from("dtf_settings").select("free_ship_min").eq("id", 1).maybeSingle();
  const toWilaya = await yalWilayaName(db, +b.wilaya_code);
  if (!b.actor) throw new Error("Missing shipment authorization");

  // Réservation : le serveur vérifie les droits, le client, l'adresse et l'état de chaque commande, et calcule les montants.
  const token = crypto.randomUUID();
  const { data: claimed, error: ce } = await db.rpc("dtf_ship_parcel_claim", { p_orders: ids, p_actor: b.actor, p_token: token, p_credit: credit });
  if (ce) throw new Error(ce.message);
  const release = async (note: string) => { try { await db.rpc("dtf_ship_parcel_release", { p_token: token, p_note: note.slice(0, 200) }); } catch (_) { /* reste réservé : vérification manuelle */ } };
  const list = claimed as { id: string; code: number; amount: number; print_amount: number }[];
  const many = list.length > 1;
  const total = list.reduce((s, x) => s + Number(x.amount || 0), 0);
  const own = !many && b.amount != null && isFinite(+b.amount) ? Math.max(0, Math.round(+b.amount)) : null; // montant saisi (une seule commande)
  const price = credit ? 0 : own ?? total;
  if (price > 150000) { await release("المبلغ أكبر من 150000 دج"); throw new Error("المبلغ أكبر من حد ياليدين (150000 دج)"); }
  // Livraison gratuite au-delà du seuil (réglages) : l'atelier paie Yalidine, le client ne paie que la commande.
  const min = +(st?.free_ship_min || 0), free = min > 0 && list.some(x => Number(x.print_amount || 0) > min);
  const codes = list.map(x => x.code).sort((x, y) => x - y), orderRef = parcelRef(codes);
  const parcel = {
    order_id: orderRef, from_wilaya_name: cfg?.yalidine_from || "Alger", firstname, familyname, contact_phone: phone,
    address: address || communeName, to_commune_name: communeName, to_wilaya_name: toWilaya,
    product_list: (b.product || `طباعة DTF — ${many ? "طلبيات" : "طلبية"} ${codes.map(c => "MD" + c).join(" + ")}`).slice(0, 250), price, do_insurance: false,
    declared_value: Math.min(150000, credit ? total : price),
    length: 0, width: 0, height: 0, weight: Math.max(0, Math.round(+b.weight || 1)), freeshipping: free,
    is_stopdesk: desk, stopdesk_id: desk ? center.center_id : undefined, has_exchange: false,
  };
  let r: any;
  try { r = await yal(db, "POST", "parcels", undefined, [parcel]); }
  catch (e) { const s = (e as any)?.status; if (s >= 400 && s < 500) await release((e as Error).message); throw e; } // coupure réseau : reste réservé
  const res = r?.[orderRef] || (r && typeof r === "object" ? Object.values(r)[0] : null) as any;
  if (!res?.success || !res?.tracking) {
    const why = res?.message || errText(r) || "سبب غير معروف";
    if (res && res.success === false && !res.tracking) await release(String(why)); // refus net : aucun colis n'existe
    throw new Error("رفضت ياليدين الطرد: " + why);
  }
  const { error: ue } = await db.rpc("dtf_ship_parcel_created", {
    p_token: token, p_actor: b.actor, p_lead: ids[0], p_tracking: res.tracking, p_label: res.label || res.labels || null, p_credit: credit, p_amount: credit ? null : own,
    p_ship: { fee: b.fee != null ? n(b.fee) : null, wilaya_code: +b.wilaya_code, commune: communeName, name: full, phone, address: parcel.address, mode: desk ? "stopdesk" : "home", center_id: desk ? center.center_id : null },
  });
  if (ue) throw new Error(`أُنشئ الطرد ${res.tracking} عند ياليدين لكن تعذّر حفظه في النظام: ${ue.message} — لا تُنشئ طرداً آخر، اتصل بالمدير`);
  if (free) await db.from("dtf_order_events").insert({ order_id: ids[0], from_status: "shipped", to_status: "shipped", note: "توصيل مجاني (الطلبية تتجاوز " + st?.free_ship_min + " دج) — تدفعه الورشة لياليدين" });
  return { carrier: "Yalidine", tracking: res.tracking, label: res.label || null, validated: true, warning: null, free, credit, amount: price, codes };
}

const FAILED = new Set(["tentative echouee", "echec livraison"]);
async function yalTrack(db: any, list: any[], errors: string[]) {
  let updated = 0;
  const numbers = [...new Set(list.map((o: any) => o.tracking_number as string))];
  for (let i = 0; i < numbers.length; i += 40) {
    const tr = numbers.slice(i, i + 40), inPart = new Set(tr); const part = list.filter((o: any) => inPart.has(o.tracking_number));
    let hist: any[], parcels: any[];
    try {
      hist = await yalAll(db, "histories", { tracking: tr.join(","), order_by: "date_status" });
      await sleep(400);
      parcels = await yalAll(db, "parcels", { tracking: tr.join(","), fields: "tracking,delivery_fee,last_status,date_last_status,label" });
      await sleep(400);
    } catch (e) { errors.push((e as Error).message); break; }
    const pMap = new Map<string, any>(parcels.map((p: any) => [p.tracking, p]));
    for (const o of part) {
      const h = hist.filter((x: any) => x.tracking === o.tracking_number).sort((a: any, b: any) => String(a.date_status).localeCompare(String(b.date_status)));
      const p = pMap.get(o.tracking_number);
      const raw = String(p?.last_status || h[h.length - 1]?.status || "");
      if (!raw) continue;
      const st = norm(raw);
      const attempts = h.filter((x: any) => FAILED.has(fold(x.status))).length;
      const reason = [...h].reverse().find((x: any) => x.reason)?.reason || null;
      const patch: Record<string, unknown> = { ship_status: st, ship_status_raw: raw, ship_synced_at: new Date().toISOString(), ship_attempts: attempts, ship_reason: reason,
        ship_events: h.slice(-40).map((a: any) => ({ s: a.status, d: a.date_status, w: [a.center_name, a.commune_name, a.wilaya_name].filter(Boolean).join(" · ") || null, r: a.reason || null })) };
      const lead = !o.ship_group || o.ship_group === o.id; // les frais et les alertes du colis comptent une seule fois
      if (p?.delivery_fee != null) patch.ship_fee = lead ? n(p.delivery_fee) : 0;
      if (p?.label && !o.ship_label_url) patch.ship_label_url = p.label;
      if (st === "delivered" && o.status !== "delivered") patch.status = "delivered";
      const newAttempt = attempts > (o.ship_attempts || 0);
      if (st !== o.ship_status || newAttempt) {
        updated++;
        if (lead && (st === "returned" || st === "hold" || newAttempt)) {
          const { data: staff } = await db.from("dtf_profiles").select("id").in("role", ["admin", "manager"]).eq("active", true);
          const t = newAttempt ? `محاولة توصيل فاشلة (${attempts})` : st === "returned" ? "طرد مرتجع" : "طرد معلّق";
          if (staff?.length) await db.from("dtf_notifications").insert(staff.map((s: any) => ({ user_id: s.id, order_id: o.id, title: `${t} — طلبية #${o.code}${o.ship_group ? ` (+${part.filter((x: any) => x.tracking_number === o.tracking_number).length - 1})` : ""}`, body: [raw, reason].filter(Boolean).join(" — ") })));
        }
      }
      await db.from("dtf_orders").update(patch).eq("id", o.id);
      if (st === "paid" && o.ship_status !== "paid") {
        const { error: pe } = await db.rpc("dtf_yalidine_mark_paid", { p_order_id: o.id });
        if (pe) errors.push("ترحيل دفعة ياليدين #" + o.code + ": " + pe.message);
      }
    }
  }
  return updated;
}

// ---------- actions ----------
async function defaultKey(db: any): Promise<string> {
  const { data } = await db.from("dtf_ship_config").select("default_carrier").eq("id", 1).maybeSingle();
  return data?.default_carrier || "expedia";
}
async function defaultCarrier(db: any): Promise<Carrier> { return carrierOf(await defaultKey(db)); }
const mapCommunes = (com: any) => rows(com).map((c: any) => ({ wilaya_code: n(c.wilaya_id), name: String(c.nom ?? c.name ?? "").trim(),
  has_desk: +c.has_stop_desk === 1 || c.has_stop_desk === true, code_postal: c.code_postal ? String(c.code_postal) : null }))
  .filter((c: any) => c.wilaya_code && c.name);

async function sync(db: any) {
  if (isYal(await defaultKey(db))) return yalSync(db);
  const c = await defaultCarrier(db);
  const [wil, fees, com] = await Promise.all([eco(c, "GET", "get/wilayas"), eco(c, "GET", "get/fees"), eco(c, "GET", "get/communes")]);
  const names = new Map<number, string>();
  for (const w of rows(wil)) { const k = n(w.wilaya_id ?? w.id ?? w.code); if (k) names.set(k, w.wilaya_name ?? w.name ?? w.nom ?? ""); }
  // get/fees : { livraison: [{ wilaya_id, tarif, tarif_stopdesk }], retours: [{ wilaya_id, tarif }], ... }
  const liv = rows(fees?.livraison ?? fees?.data?.livraison ?? fees);
  const ret = new Map<number, number | null>(rows(fees?.retours ?? fees?.retour ?? []).map((r: any) => [n(r.wilaya_id) as number, n(r.tarif)]));
  const rates = liv.map((r: any) => ({ wilaya_code: n(r.wilaya_id ?? r.code_wilaya), name: names.get(n(r.wilaya_id) as number) || null,
    home: n(r.tarif ?? r.tarif_livraison ?? r.home), desk: n(r.tarif_stopdesk ?? r.stop_desk ?? r.desk), retour: ret.get(n(r.wilaya_id) as number) ?? null,
    carrier: c.key, updated_at: new Date().toISOString() })).filter((r: any) => r.wilaya_code);
  const uniq = [...new Map(mapCommunes(com).map((x: any) => [x.wilaya_code + "|" + x.name, { ...x, carrier: c.key }])).values()];
  // Les tables gardent seulement la société par défaut : on retire ce qui n'est plus servi.
  if (rates.length) {
    const { error } = await db.from("dtf_ship_rates").upsert(rates); if (error) throw error;
    await db.from("dtf_ship_rates").delete().not("wilaya_code", "in", `(${rates.map((r: any) => r.wilaya_code).join(",")})`);
  }
  if (uniq.length) {
    await db.from("dtf_ship_communes").delete().or(`carrier.is.null,carrier.neq.${c.key}`);
    for (let i = 0; i < uniq.length; i += 500) { const { error } = await db.from("dtf_ship_communes").upsert(uniq.slice(i, i + 500)); if (error) throw error; }
  }
  await db.from("dtf_ship_config").update({ last_sync: new Date().toISOString(), last_error: null }).eq("id", 1);
  return { carrier: c.name, rates: rates.length, communes: uniq.length, host: c.host, sample: rates.length ? undefined : { feesKeys: fees && typeof fees === "object" ? Object.keys(fees) : typeof fees } };
}

async function create(db: any, b: any) {
  if (isYal(b.carrier || await defaultKey(db))) return yalCreate(db, b);
  const c = b.carrier ? carrierOf(b.carrier) : await defaultCarrier(db);
  const { data: o, error } = await db.from("dtf_orders").select("*").eq("id", b.order_id).maybeSingle();
  if (error) throw error; if (!o) throw new Error("الطلبية غير موجودة");
  if (o.tracking_number) throw new Error("هذه الطلبية أُرسلت من قبل — رقم التتبع " + o.tracking_number);
  const desk = b.stop_desk ? 1 : 0;
  const phone = String(b.phone || "").replace(/\D/g, "").replace(/^213/, "0");
  if (phone.length < 9) throw new Error("رقم الهاتف غير صحيح");
  if (!b.wilaya_code || !b.commune) throw new Error("اختر الولاية والبلدية");
  const params = {
    reference: "MYDTF-" + o.code, nom_client: String(b.name || "").trim(), telephone: phone, telephone_2: b.phone2 || "",
    adresse: String(b.address || b.commune).trim(), code_wilaya: b.wilaya_code, commune: b.commune, montant: Math.round(+b.amount || 0),
    produit: (b.product || `طباعة DTF — طلبية ${o.code}`).slice(0, 255), remarque: b.note || "", type: 1, stop_desk: desk,
    code_postal: desk && b.code_postal ? b.code_postal : "", weight: b.weight || "",
  };
  if(!b._claim)throw new Error("Missing shipment authorization");
  await b._claim();
  const r = await eco(c, "POST", "create/order", params);
  const tracking = r?.tracking || r?.data?.tracking;
  if (!okRes(r) && !tracking) throw new Error(errText(r) || `رفضت ${c.name} إنشاء الطرد`);
  // Validation sans demande de ramassage : l'atelier dépose lui-même le colis au bureau.
  let validated = true, vErr = "";
  try { const v = await eco(c, "POST", "valid/order", { tracking, ask_collection: 0 }); if (v && v.success != null && !okRes(v)) { validated = false; vErr = errText(v); } }
  catch (e) { validated = false; vErr = (e as Error).message; }
  const { error: ue } = await db.from("dtf_orders").update({
    carrier: c.name, tracking_number: tracking, status: "shipped", shipped_at: new Date().toISOString(), ship_status: "created",
    ship_status_raw: validated ? "مُرسل" : "أُنشئ دون تأكيد", ship_cod: params.montant, ship_wilaya_code: b.wilaya_code,
    ship_commune: b.commune, ship_name: params.nom_client, ship_phone: phone, ship_address: params.adresse,
    delivery_mode: desk ? "stopdesk" : "home",
  }).eq("id", o.id);
  if (ue) throw ue;
  return { carrier: c.name, tracking, validated, warning: validated ? null : `أُنشئ الطرد لكن لم يُؤكَّد عند ${c.name}: ` + vErr };
}

async function track(db: any) {
  const SEL = "id,code,carrier,tracking_number,ship_status,status,ship_attempts,ship_label_url,ship_group";
  const { data: list, error } = await db.from("dtf_orders").select(SEL)
    .in("carrier", [...Object.values(CARRIERS).map(c => c.name), "Yalidine"]).not("tracking_number", "is", null).not("shipped_at", "is", null).neq("status", "delivered").or("ship_status.is.null,ship_status.not.in.(delivered,returned,cancelled)").limit(300);
  if (error) throw error;
  // Les commandes Yalidine déjà livrées restent suivies tant que Yalidine n'a pas confirmé
  // le versement ("paiements prêts" / "payé et archivé"), sinon la synchronisation s'arrête
  // au statut "livré" et ne voit jamais le passage à "payé".
  const { data: pending } = await db.from("dtf_orders").select(SEL)
    .eq("carrier", "Yalidine").is("ship_paid_at", null).not("tracking_number", "is", null).not("ship_cod", "is", null).gt("ship_cod", 0).limit(300);
  const merged = new Map<string, any>();
  for (const o of [...(list || []), ...(pending || [])]) merged.set(o.id, o);
  const all = [...merged.values()];
  let updated = 0; const errors: string[] = [];
  const yl = all.filter((o: any) => o.carrier === "Yalidine");
  if (yl.length) {
    const k = await yalKeys(db);
    if (!k.id || !k.token) errors.push("مفتاحا ياليدين غير مضافين"); else updated += await yalTrack(db, yl, errors);
  }
  for (const c of Object.values(CARRIERS)) {
  const mine = all.filter((o: any) => o.carrier === c.name);
  if (!mine.length) continue;
  if (!c.token) { errors.push(`مفتاح ${c.name} غير مضاف`); continue; }
  for (let i = 0; i < mine.length; i += 100) {
    const part = mine.slice(i, i + 100);
    let b: any;
    try { b = await eco(c, "GET", "get/trackings/info", { trackings: part.map((o: any) => o.tracking_number) }); }
    catch (e) { errors.push((e as Error).message); break; }
    const map = new Map<string, any>();
    const src = b?.data ?? b;
    if (Array.isArray(src)) src.forEach((r: any) => r?.tracking && map.set(r.tracking, r));
    else if (src && typeof src === "object") Object.entries(src).forEach(([k, r]) => r && typeof r === "object" && map.set(k, r));
    for (const o of part) {
      const r = map.get(o.tracking_number); if (!r) continue;
      const acts: any[] = Array.isArray(r.activity) ? r.activity : [];
      const lastAct = acts.length ? acts[acts.length - 1] : null;
      const raw = String(lastAct?.status ?? r.status ?? "");
      const st = norm(raw);
      const patch: Record<string, unknown> = { ship_status: st, ship_status_raw: raw || null, ship_synced_at: new Date().toISOString(),
        ship_events: acts.slice(-30).map(a => ({ s: a.status, d: `${a.date ?? ""} ${a.time ?? ""}`.trim(), w: a.station ?? a.scanLocation ?? null })) };
      if (st === "delivered" && o.status !== "delivered") patch.status = "delivered";
      if (st !== o.ship_status) {
        updated++;
        if (st === "returned" || st === "attempt" || st === "hold") {
          const { data: staff } = await db.from("dtf_profiles").select("id").in("role", ["admin", "manager"]).eq("active", true);
          const t = st === "returned" ? "طرد مرتجع" : st === "attempt" ? "محاولة توصيل فاشلة" : "طرد معلّق";
          if (staff?.length) await db.from("dtf_notifications").insert(staff.map((s: any) => ({ user_id: s.id, order_id: o.id, title: `${t} — طلبية #${o.code}`, body: raw })));
        }
      }
      await db.from("dtf_orders").update(patch).eq("id", o.id);
    }
  }
  }
  await db.from("dtf_ship_config").update({ last_track: new Date().toISOString(), last_error: errors.length ? errors.join(" | ").slice(0, 300) : null }).eq("id", 1);
  return { checked: all.length, updated, errors };
}

async function cancel(db: any, b: any, actor: string | null) {
  const { data: o } = await db.from("dtf_orders").select("id,carrier,tracking_number").eq("id", b.order_id).maybeSingle();
  if (!o?.tracking_number) throw new Error("لا يوجد طرد لهذه الطلبية");
  if (isYal(o.carrier)) {
    let ok = false, why = "";
    try {
      const r = await yal(db, "DELETE", "parcels/" + encodeURIComponent(o.tracking_number));
      const rows2 = Array.isArray(r) ? r : r && typeof r === "object" ? Object.values(r) : [];
      ok = rows2.some((x: any) => x && (x.deleted === true || x.deleted === 1)) || r?.deleted === true;
    } catch (e) { const st = (e as any)?.status; if (!(st >= 400 && st < 500) || st === 401 || st === 403) throw e; why = (e as Error).message; }
    if (!ok) {
      // Colis peut-être déjà supprimé sur le site de Yalidine : on le vérifie dans la liste avant de libérer les commandes.
      const l = await yal(db, "GET", "parcels", { tracking: o.tracking_number, fields: "tracking,last_status" });
      if (!Array.isArray(l?.data)) throw new Error("تعذّر التحقق من الطرد عند ياليدين — أعد المحاولة بعد دقيقة");
      const still = l.data.find((x: any) => x?.tracking === o.tracking_number);
      if (still) throw new Error(`لا يمكن إلغاء هذا الطرد عند ياليدين، حالته الآن «${still.last_status || "؟"}» (يُلغى فقط وهو «En préparation»)${why ? " — " + why : ""}`);
    }
    const { data: count, error } = await db.rpc("dtf_ship_parcel_cancelled", { p_tracking: o.tracking_number, p_actor: actor });
    if (error) throw new Error(`أُلغي الطرد عند ياليدين لكن تعذّر تحديث الطلبيات: ${error.message}`);
    return { cancelled: true, orders: count };
  } else {
  const c = carrierOf(o.carrier);
  const r = await eco(c, "DELETE", "delete/order", { tracking: o.tracking_number });
  if (r && (r.delete === "fail" || r.success === false)) throw new Error(`لا يمكن إلغاء هذا الطرد بعد الآن عند ${c.name}`);
  }
  await db.from("dtf_orders").update({ tracking_number: null, carrier: null, ship_status: null, ship_status_raw: null, ship_events: null, shipped_at: null, status: "printed", ship_label_url: null, ship_attempts: 0, ship_reason: null, ship_center_id: null }).eq("id", o.id);
  return { cancelled: true };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = createClient(url, service, { auth: { persistSession: false } });
  let body: any = {}; try { body = await req.json(); } catch { /* vide */ }
  const action = String(body.action || "");
  // Authentification : tâche planifiée (clé secrète en base) ou membre admin / gérant.
  const cronKey = req.headers.get("x-cron-key");
  let byCron = false;
  let actor: string | null = null;
  if (cronKey) {
    const { data } = await db.from("dtf_ship_config").select("cron_key").eq("id", 1).maybeSingle();
    if (!data || data.cron_key !== cronKey) return json({ error: "clé invalide" }, 401);
    if (!["track", "sync", "cleanup"].includes(action)) return json({ error: "action interdite" }, 403);
    byCron = true;
  } else {
    const auth = req.headers.get("Authorization") || "";
    if (!auth.startsWith("Bearer ")) return json({ error: "غير مسجّل" }, 401);
    const asUser = createClient(url, anon, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    const { data: role, error } = await asUser.rpc("dtf_my_role");
    if (error) return json({ error: "انتهت جلستك — أعد الدخول بحسابك" }, 401);
    const {data: identity,error:identityError}=await asUser.auth.getUser();
    if(identityError||!identity.user)return json({error:"غير مسجّل"},401);
    actor=identity.user.id;
    if (!["admin", "manager"].includes(role)) {
      if(role!=="printer"||!["label","printer_create"].includes(action))return json({error:"هذه العملية خاصة بالمدير والمسيّر"},403);
      const {data:card,error:accessError}=await asUser.rpc("dtf_printer_slip_card",{p_order:body.order_id});
      if(accessError||card?.kind!==(action==="label"?"carrier":"waiting"))return json({error:"الطلبية أو البوردرو غير متاح"},403);
    }
  }
  try {
    const yk = await yalKeys(db);
    const yalOn = !!(yk.id && yk.token);
    const anyToken = Object.values(CARRIERS).some(c => c.token) || yalOn;
    if (action === "set_keys") {
      if (byCron) return json({ error: "action interdite" }, 403);
      const id = String(body.api_id || "").trim(), token = String(body.api_token || "").trim();
      if (!id || !token) throw new Error("أدخل API ID و API Token");
      yalKeyCache = { id, token };
      await yal(db, "GET", "wilayas", { page_size: 1 });
      const { error } = await db.from("dtf_ship_keys").upsert({ carrier: "yalidine", api_id: id, api_token: token, updated_at: new Date().toISOString() });
      if (error) throw error;
      return json({ ok: true });
    }
    if (action === "set_from") {
      if (byCron) return json({ error: "action interdite" }, 403);
      await db.from("dtf_ship_config").update({ yalidine_from: String(body.from || "Alger").trim() }).eq("id", 1);
      return json({ ok: true });
    }
    if (action === "status") {
      const { data } = await db.from("dtf_ship_config").select("origin,last_sync,last_track,last_error,default_carrier,yalidine_from").eq("id", 1).maybeSingle();
      const { count } = await db.from("dtf_ship_rates").select("wilaya_code", { count: "exact", head: true });
      return json({ carriers: [...Object.values(CARRIERS).map(c => ({ key: c.key, name: c.name, secret: c.secret, configured: !!c.token })),
        { key: "yalidine", name: "Yalidine", secret: "", configured: yalOn, keys_in_site: true }], rates: count || 0, ...data });
    }
    if (action === "set_default") {
      const key = isYal(body.carrier) ? "yalidine" : carrierOf(String(body.carrier || "")).key;
      await db.from("dtf_ship_config").update({ default_carrier: key }).eq("id", 1);
      return json({ default_carrier: key });
    }
    if (action === "test" && isYal(body.carrier || await defaultKey(db))) {
      const w = await yal(db, "GET", "wilayas", { page_size: 1 });
      return json({ ok: true, carrier: "Yalidine", host: "api.yalidine.app", r: { wilayas: w?.total_data ?? null } });
    }
    if (action === "test") {
      const c = body.carrier ? carrierOf(body.carrier) : await defaultCarrier(db);
      const r = await eco(c, "GET", "validate/token", { api_token: c.token }).catch(async () => ({ fallback: rows(await eco(c, "GET", "get/wilayas")).length }));
      return json({ ok: true, carrier: c.name, host: c.host, r });
    }
    if (action === "communes" && isYal(body.carrier)) {
      const list = await yalAll(db, "communes", { wilaya_id: body.wilaya_code });
      return json({ communes: list.map((c: any) => ({ wilaya_code: c.wilaya_id, name: c.name, has_desk: !!+c.has_stop_desk, code_postal: null })) });
    }
    if (action === "communes") {
      const c = carrierOf(String(body.carrier || ""));
      return json({ communes: mapCommunes(await eco(c, "GET", "get/communes", { wilaya_id: body.wilaya_code })).filter((x: any) => !body.wilaya_code || x.wilaya_code === +body.wilaya_code) });
    }
    if (action === "sync") {
      if (byCron) { const dk = await defaultKey(db); if (isYal(dk) ? !yalOn : !carrierOf(dk).token) return json({ skipped: true }); }
      return json(await sync(db));
    }
    if (action === "track") { if (byCron && !anyToken) return json({ skipped: true }); return json(await track(db)); }
    if (action === "cleanup") {
      // Images dont la commande a été supprimée (stockage libéré).
      const { data: names, error } = await db.rpc("dtf_orphan_images");
      if (error) throw error;
      const list = (names || []).map((x: any) => typeof x === "string" ? x : x.dtf_orphan_images);
      for (let i = 0; i < list.length; i += 100) { const { error: e } = await db.storage.from("dtf-images").remove(list.slice(i, i + 100)); if (e) throw e; }
      return json({ removed: list.length });
    }
    if (action === "create" || action === "printer_create") {
      if(!actor)throw new Error("غير مسموح");
      const picked:string[]=[...new Set<string>([body.order_id,...(Array.isArray(body.orders)?body.orders:[])].map(String))];
      const credit=body.credit===true;
      if(picked.length>30||picked.some(x=>!/^[0-9a-f-]{36}$/i.test(x)))throw new Error("قائمة طلبيات غير صالحة");
      if(action==="printer_create"){
        const {data:o,error}=await db.from("dtf_orders").select("id,code,ship_name,ship_phone,ship_wilaya_code,ship_commune,ship_address,ship_center_id,delivery_mode,print_amount,amount_paid,ship_fee").eq("id",body.order_id).maybeSingle();
        if(error||!o)throw new Error("الطلبية غير موجودة");
        body={order_id:o.id,carrier:"yalidine",name:o.ship_name,phone:o.ship_phone,wilaya_code:o.ship_wilaya_code,commune:o.ship_commune,address:o.ship_address,stop_desk:o.delivery_mode==="stopdesk",center_id:o.ship_center_id,fee:o.ship_fee};
      }
      if(isYal(body.carrier||await defaultKey(db)))return json(await yalCreate(db,{...body,orders:picked,credit,actor}));
      if(picked.length>1||credit)throw new Error("جمع الطلبيات والدين متاحان مع ياليدين فقط");
      const token=crypto.randomUUID();
      body._claim=async()=>{const {error}=await db.rpc("dtf_ship_create_claim",{p_order:body.order_id,p_actor:actor,p_token:token});if(error)throw new Error(error.message);};
      return json(await create(db,body));
    }
    if (action === "cancel") return json(await cancel(db, body, actor));
    if (action === "label") {
      const { data: o } = await db.from("dtf_orders").select("carrier,tracking_number,ship_label_url").eq("id", body.order_id).maybeSingle();
      if (!o?.tracking_number) throw new Error("لا يوجد طرد لهذه الطلبية");
      if (isYal(o.carrier)) {
        let u = o.ship_label_url;
        if (!u) { const p = await yal(db, "GET", "parcels/" + encodeURIComponent(o.tracking_number)); u = p?.label || p?.data?.[0]?.label || null; }
        if (!u) throw new Error("البوردرو غير متوفر بعد عند ياليدين");
        try {
          const r = await fetch(u);
          if (r.ok && (r.headers.get("content-type") || "").includes("pdf")) {
            const pdf = new Uint8Array(await r.arrayBuffer());
            let s2 = ""; for (let i = 0; i < pdf.length; i += 0x8000) s2 += String.fromCharCode(...pdf.subarray(i, i + 0x8000));
            return json({ pdf: btoa(s2), tracking: o.tracking_number, url: u });
          }
        } catch (_) { /* lien à ouvrir */ }
        return json({ url: u, tracking: o.tracking_number });
      }
      const pdf = await eco(carrierOf(o.carrier), "GET", "get/order/label", { tracking: o.tracking_number }, true) as Uint8Array;
      let s = ""; for (let i = 0; i < pdf.length; i += 0x8000) s += String.fromCharCode(...pdf.subarray(i, i + 0x8000));
      return json({ pdf: btoa(s), tracking: o.tracking_number });
    }
    return json({ error: "action inconnue" }, 400);
  } catch (e) {
    const msg = (e as Error).message || String(e);
    if (byCron) await db.from("dtf_ship_config").update({ last_error: msg.slice(0, 300) }).eq("id", 1);
    return json({ error: msg }, 400);
  }
});
