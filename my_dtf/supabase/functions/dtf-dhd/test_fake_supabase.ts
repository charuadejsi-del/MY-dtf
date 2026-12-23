// Faux client Supabase pour parcel_test.ts (mémoire seulement).
export const state: any = { role: "admin", orders: [], rpc: [], updates: [], inserts: [], failCreated: false };
class Q {
  f: ((o: any) => boolean)[] = []; op = "select"; patch: any; one = false;
  constructor(public table: string) {}
  select() { return this; } order() { return this; } limit() { return this; } or() { return this; } gt() { return this; }
  eq(k: string, v: any) { this.f.push(o => o[k] === v); return this; } neq(k: string, v: any) { this.f.push(o => o[k] !== v); return this; }
  in(k: string, v: any[]) { if (this.table === "dtf_orders") this.f.push(o => v.includes(o[k])); return this; } is(k: string, v: any) { this.f.push(o => (o[k] ?? null) === v); return this; }
  not(k: string) { this.f.push(o => o[k] != null); return this; }
  maybeSingle() { this.one = true; return this; }
  update(p: any) { this.op = "update"; this.patch = p; return this; } insert(rows: any) { state.inserts.push({ table: this.table, rows }); return Promise.resolve({ error: null }); }
  rows(): any[] { return ({ dtf_orders: state.orders, dtf_ship_config: [{ id: 1, default_carrier: "yalidine", yalidine_from: "Béjaïa" }], dtf_settings: [{ id: 1, free_ship_min: 0 }], dtf_ship_rates: [{ wilaya_code: 9, name: "Blida" }], dtf_profiles: [{ id: "boss", active: true }] } as any)[this.table] || []; }
  then(ok: any, ko: any) {
    const hit = this.rows().filter(o => this.f.every(g => g(o)));
    if (this.op === "update") { for (const o of hit) { if (this.table === "dtf_orders") state.updates.push({ id: o.id, patch: this.patch }); Object.assign(o, this.patch); } return Promise.resolve({ data: null, error: null }).then(ok, ko); }
    return Promise.resolve({ data: this.one ? structuredClone(hit[0] ?? null) : structuredClone(hit), error: null }).then(ok, ko);
  }
}
export function createClient() {
  return {
    from: (t: string) => new Q(t), auth: { getUser: async () => ({ data: { user: { id: "actor-1" } }, error: null }) },
    rpc: async (fn: string, args: any) => {
      if (fn === "dtf_my_role") return { data: state.role, error: null };
      if (fn === "dtf_printer_slip_card") return { data: { kind: "waiting" }, error: null };
      state.rpc.push({ fn, args });
      if (fn === "dtf_ship_parcel_claim") return { data: args.p_orders.map((i: string) => state.orders.find((o: any) => o.id === i)).map((o: any) => ({ id: o.id, code: o.code, amount: o.print_amount - o.amount_paid, print_amount: o.print_amount })), error: null };
      if (fn === "dtf_ship_parcel_created" && state.failCreated) return { data: null, error: { message: "panne" } };
      return { data: fn === "dtf_ship_parcel_cancelled" ? 4 : null, error: null };
    },
  };
}
