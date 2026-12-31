// Colis Yalidine commun : base et société simulées (aucun appel réel). Lancer :
//   deno test -A --import-map=test_import_map.json parcel_test.ts
import { state } from "./test_fake_supabase.ts";
const eq = (a: unknown, b: unknown, m = "") => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} attendu ${JSON.stringify(b)}, reçu ${JSON.stringify(a)}`); };
for (const k of ["SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"]) Deno.env.set(k, "https://x.test");
Deno.env.set("YALIDINE_API_ID", "id"); Deno.env.set("YALIDINE_API_TOKEN", "tok");
let handler: (r: Request) => Promise<Response>;
(Deno as any).serve = (h: any) => { handler = h; };
let http: { method: string; url: string; body: any }[] = [], reply: (c: { method: string; url: string; body: any }) => [number, unknown] = () => [200, {}];
globalThis.fetch = (async (u: any, i: any = {}) => { const c = { method: i.method || "GET", url: String(u), body: i.body ? JSON.parse(i.body) : null }; http.push(c); const [s, b] = reply(c); return new Response(JSON.stringify(b), { status: s }); }) as any;
const { parcelRef } = await import("./index.ts");
const id = (k: number) => `00000000-0000-0000-0000-${String(k).padStart(12, "0")}`;
const base = (k: number, amount: number) => ({ id: id(k), code: 100 + k, carrier: null, tracking_number: null, ship_status: null, status: "printed", ship_name: "Client Test", ship_phone: "0555000000", ship_wilaya_code: 9, ship_commune: "Blida",
  ship_address: "rue 1", delivery_mode: "home", ship_center_id: null, print_amount: amount, amount_paid: 0, ship_fee: 600, ship_attempts: 0, ship_group: null, ship_cod: null, shipped_at: null, ship_paid_at: null });
const reset = (role = "printer") => { http = []; state.role = role; state.rpc = []; state.updates = []; state.inserts = []; state.orders = [base(1, 800), base(2, 5890), base(3, 850), base(4, 10385)]; state.failCreated = false; };
const call = async (body: any) => { const r = await handler(new Request("https://x.test", { method: "POST", headers: { Authorization: "Bearer t" }, body: JSON.stringify(body) })); return [r.status, await r.json()] as [number, any]; };
const okParcel = (c: any): [number, unknown] => [200, { [c.body[0].order_id]: { success: true, tracking: "yal-T1", label: "https://l" } }];

Deno.test("référence du bordereau", () => { eq(parcelRef([110]), "MD110"); eq(parcelRef([110, 111, 112, 115]), "MD110-111-112-115"); eq(parcelRef(Array.from({ length: 15 }, (_, i) => 110 + i)), "MD110-x15"); });
Deno.test("4 commandes : un seul colis, un seul montant", async () => {
  reset(); reply = okParcel; const [s, b] = await call({ action: "printer_create", order_id: id(1), orders: [id(1), id(2), id(3), id(4)] });
  eq(s, 200, JSON.stringify(b)); const posts = http.filter(c => c.method === "POST"); eq(posts.length, 1); eq(posts[0].body.length, 1); const p = posts[0].body[0];
  eq([p.price, p.declared_value, p.order_id, p.freeshipping], [17925, 17925, "MD101-102-103-104", false]);
  const fin = state.rpc.find(x => x.fn === "dtf_ship_parcel_created")!.args; eq([fin.p_credit, fin.p_amount, fin.p_lead, fin.p_tracking, fin.p_ship.fee], [false, null, id(1), "yal-T1", 600]);
});
Deno.test("سماح بالدين : rien à encaisser, valeur déclarée conservée", async () => {
  reset(); reply = okParcel; const [s] = await call({ action: "printer_create", order_id: id(1), orders: [id(2)], credit: true }); eq(s, 200);
  const p = http.find(c => c.method === "POST")!.body[0]; eq([p.price, p.declared_value, p.freeshipping], [0, 6690, false]);
  eq(state.rpc.find(x => x.fn === "dtf_ship_parcel_claim")!.args.p_credit, true); eq(state.rpc.find(x => x.fn === "dtf_ship_parcel_created")!.args.p_credit, true);
});
Deno.test("ancienne application : une commande, montant saisi par le gérant", async () => {
  reset("admin"); reply = okParcel; const [s] = await call({ action: "create", carrier: "yalidine", order_id: id(2), name: "Client Test", phone: "0555000000", wilaya_code: 9, commune: "Blida", address: "rue 1", amount: 5000, fee: 600 });
  eq(s, 200); const p = http.find(c => c.method === "POST")!.body[0]; eq([p.price, p.order_id], [5000, "MD102"]); eq(state.rpc.find(x => x.fn === "dtf_ship_parcel_created")!.args.p_amount, 5000);
});
Deno.test("refus net : réservation libérée ; panne : réservation gardée", async () => {
  reset(); reply = c => [200, { [c.body[0].order_id]: { success: false, message: "commune" } }]; let [s] = await call({ action: "printer_create", order_id: id(1) }); eq(s, 400); eq(state.rpc.some(x => x.fn === "dtf_ship_parcel_release"), true);
  reset(); reply = () => [422, { message: "invalide" }]; [s] = await call({ action: "printer_create", order_id: id(1) }); eq(s, 400); eq(state.rpc.some(x => x.fn === "dtf_ship_parcel_release"), true);
  reset(); reply = () => [500, { message: "panne" }]; [s] = await call({ action: "printer_create", order_id: id(1) }); eq(s, 400); eq(state.rpc.some(x => x.fn === "dtf_ship_parcel_release"), false);
});
Deno.test("colis créé mais non enregistré : le numéro est donné", async () => { reset(); reply = okParcel; state.failCreated = true; const [s, b] = await call({ action: "printer_create", order_id: id(1) }); eq(s, 400); eq(b.error.includes("yal-T1"), true); eq(state.rpc.some(x => x.fn === "dtf_ship_parcel_release"), false); });
Deno.test("dépassement de 150000 دج : aucun envoi", async () => { reset(); state.orders[0].print_amount = 149000; reply = okParcel; const [s] = await call({ action: "printer_create", order_id: id(1), orders: [id(2)] }); eq(s, 400); eq(http.length, 0); eq(state.rpc.some(x => x.fn === "dtf_ship_parcel_release"), true); });
Deno.test("annulation : une seule suppression pour tout le colis", async () => {
  reset("admin"); state.orders.forEach((o: any) => Object.assign(o, { carrier: "Yalidine", tracking_number: "yal-T1", ship_group: id(1) })); reply = () => [200, [{ tracking: "yal-T1", deleted: true }]];
  const [s] = await call({ action: "cancel", order_id: id(3) }); eq(s, 200); eq(http.filter(c => c.method === "DELETE").length, 1); eq(state.rpc.find(x => x.fn === "dtf_ship_parcel_cancelled")!.args.p_tracking, "yal-T1");
  reset("printer"); eq((await call({ action: "cancel", order_id: id(3) }))[0], 403);
});
Deno.test("annulation : colis déjà supprimé chez Yalidine", async () => {
  const go = async (del: [number, unknown], list: [number, unknown]) => { reset("admin"); Object.assign(state.orders[0], { carrier: "Yalidine", tracking_number: "yal-T1" }); reply = c => c.method === "DELETE" ? del : list; const r = await call({ action: "cancel", order_id: id(1) }); return [r[0], state.rpc.some((x: any) => x.fn === "dtf_ship_parcel_cancelled"), String(r[1].error || "")]; };
  eq((await go([404, { message: "introuvable" }], [200, { data: [], total_data: 0 }])).slice(0, 2), [200, true]);
  eq((await go([200, [{ tracking: "yal-T1", deleted: false }]], [200, { data: [] }])).slice(0, 2), [200, true]);
  const still = await go([422, { message: "non" }], [200, { data: [{ tracking: "yal-T1", last_status: "Expédié" }] }]); eq(still.slice(0, 2), [400, false]); eq((still[2] as string).includes("Expédié"), true);
  eq((await go([500, {}], [200, { data: [] }])).slice(0, 2), [400, false]); eq((await go([403, {}], [200, { data: [] }])).slice(0, 2), [400, false]); eq((await go([404, {}], [200, { message: "?" }])).slice(0, 2), [400, false]);
});
Deno.test("suivi : frais une fois, toutes les commandes livrées puis payées", async () => {
  reset("admin"); state.orders.forEach((o: any) => Object.assign(o, { carrier: "Yalidine", tracking_number: "yal-T1", ship_group: id(1), status: "shipped", ship_status: "out", ship_cod: 1, shipped_at: "x" }));
  const go = async (last: string) => { reply = c => [200, c.url.includes("histories") ? { data: [] } : { data: [{ tracking: "yal-T1", delivery_fee: 600, last_status: last }] }]; return await call({ action: "track" }); };
  eq((await go("Livré"))[0], 200); eq(http.filter(c => c.url.includes("histories")).length, 1); eq(new URL(http.find(c => c.url.includes("/parcels"))!.url).searchParams.get("tracking"), "yal-T1");
  eq(state.updates.map((u: any) => [u.id, u.patch.ship_fee, u.patch.status]), [1, 2, 3, 4].map(k => [id(k), k === 1 ? 600 : 0, "delivered"]));
  http = []; state.updates = []; await go("Payé et archivé"); eq(state.rpc.filter(x => x.fn === "dtf_yalidine_mark_paid").length, 4);
  // colis bloqué : une seule alerte par responsable
  state.inserts = []; await go("Bloqué"); eq(state.inserts.filter((x: any) => x.table === "dtf_notifications").length, 1); eq(state.inserts[0].rows[0].title.includes("(+3)"), true);
});
