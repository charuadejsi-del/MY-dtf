// Le site construit (dist) dans un vrai navigateur, avec un serveur simulé : commander, reprendre un envoi coupé, annuler, écrire.
import { chromium } from 'playwright-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import assert from 'node:assert/strict';
const DIST = new URL('../dist', import.meta.url).pathname, PIC = new URL('../public/icon-512.png', import.meta.url).pathname, PIC2 = new URL('../public/logo.png', import.meta.url).pathname;
const TYPES = { js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', html: 'text/html', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', woff2: 'font/woff2' };
const server = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/__time') return r.end(JSON.stringify({ t: Date.now() })); if (p === '/') p = '/index.html'; const f = path.join(DIST, p); if (!f.startsWith(DIST) || !fs.existsSync(f)) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', TYPES[f.split('.').pop()] || 'application/octet-stream'); fs.createReadStream(f).pipe(r); });
await new Promise(ok => server.listen(0, '127.0.0.1', ok)); const ORIGIN = 'http://127.0.0.1:' + server.address().port;
const U = '11111111-1111-4111-8111-111111111111', NEW = '33333333-3333-4333-8333-333333333333', b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const user = { id: U, email: 'client@example.com', aud: 'authenticated', role: 'authenticated', user_metadata: {}, app_metadata: {} }, session = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: U, exp: 4102444800 })}.x`, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, user };
const order = (n, status, x = {}) => ({ id: `22222222-2222-4222-8222-${String(n).padStart(12, '0')}`, code: n, client_id: U, status, order_source: 'app', order_type: 'print', kind: 'design', service_id: 'dtf', billed_meters: 2, print_amount: 3200, delivery_fee: 0, amount_paid: 0, delivery_mode: 'pickup', created_at: new Date(1.8e12 + n * 1e6).toISOString(), needs_confirmation: false, ...x });
const settings = { film_width_cm: 58, gap_cm: .3, allow_rotation: true, price_per_meter: 1600, price_tiers: [], min_order_amount: 200, meter_rounding_step: 0, free_ship_min: 7000, is_open: true, workshop_phone: '0550000000' };
const services = [{ id: 'dtf', name: 'DTF', active: true, sort: 1, price_per_meter: 1600 }, { id: 'uv_dtf', name: 'UV DTF', active: true, sort: 2, price_per_meter: 4600, min_order_amount: 500 }];
const profile = { id: U, role: 'client', active: true, full_name: 'Client Essai', phone: '0550000000', wilaya: 'Béjaïa', commune: 'Béjaïa', address: '', client_code: '00001' };

async function open(browser, viewport, touch = false) {
  const orders = [order(214, 'printing'), order(209, 'ready_pickup', { pickup_code: '1234567890' }), order(212, 'new', { needs_confirmation: true })], calls = [], errors = [], saved = new Set(); let uploads = 0, slots = [];
  const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch });
  await ctx.addInitScript(s => { localStorage.setItem('dg_lang', 'ar'); localStorage.setItem('sb-rgvstogngayhbyvijrbd-auth-token', s); }, JSON.stringify(session));
  await ctx.route(u => u.origin !== ORIGIN && !/^(blob|data):/.test(u.href), async r => {
    const q = r.request(), u = new URL(q.url()), p = u.pathname, J = (v, status = 200) => r.fulfill({ status, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'content-type': 'application/json' }, body: JSON.stringify(v) });
    if (q.method() === 'OPTIONS') return J({}); let body = null; try { body = q.postDataJSON(); } catch (_) {} if (q.method() !== 'GET') calls.push([p.split('/').pop(), body]);
    if (p.includes('/auth/v1/')) return J(user);
    if (p.includes('/storage/v1/object/sign/')) return J([]);
    if (p.includes('/storage/v1/object/')) return !p.includes('thumb_') && ++uploads === 2 ? J({ message: 'coupure' }, 500) : J({ Key: 'ok' });
    const fn = p.match(/rpc\/(\w+)/)?.[1], one = /vnd\.pgrst\.object/.test(q.headers().accept || '');
    if (fn === 'dtf_client_snapshot') return J({ settings, orders, messages: [], notifications: [], services }); if (fn === 'dtf_my_service_prices') return J({}); if (fn === 'dtf_client_sync_checkpoint') return J({ cursor: 1, sections: [] });
    if (fn === 'dtf_rewards_my_snapshot') return J({ enabled: true, financial_ready: true, target: 30, progress: 18, discount_pct: 10, coupons: [], credits: [], cycles: [] });
    if (fn === 'dtf_client_order_insights') return J({ items: [], payments: [], live: body.p_order === orders.find(o => o.code === 214).id ? { progress: 65, printed_m: 1.3, planned_m: 2, remaining_m: .7 } : null });
    if (fn === 'dtf_create_order_v2') { if (slots.length !== body.p_files.length) slots = body.p_files.map((_, i) => `44444444-4444-4444-8444-${String(i).padStart(12, '0')}`); return J({ order: { id: NEW }, slots, uploaded: [...saved], submitted: false }); }
    if (fn === 'dtf_submit_order_v2') { orders.unshift(order(215, 'new', { id: NEW, needs_confirmation: true })); return J(null); }
    if (['dtf_my_missing_file_orders', 'dtf_client_catalog', 'dtf_client_quotes_list'].includes(fn)) return J([]); if (fn) return J(null);
    const t = p.match(/rest\/v1\/(\w+)/)?.[1]; if (t === 'dtf_order_images' && q.method() === 'POST') { saved.add(body.id); return J([]); }
    if (t === 'dtf_profiles') return J(one ? profile : [profile]); if (t === 'dtf_settings') return J(one ? settings : [settings]); if (t === 'dtf_services') return J(services);
    if (t === 'dtf_orders') { const id = u.searchParams.get('id')?.slice(3), o = orders.find(x => x.id === id); return J(id ? (one ? o : [o]) : orders); }
    return one ? J({ code: 'PGRST116', details: '0 rows' }, 406) : J([]);
  });
  const page = await ctx.newPage(); page.on('pageerror', e => errors.push(e.message)); await page.goto(ORIGIN + '/#/'); await page.locator('.ways').waitFor();
  return { page, calls, errors, orders, named: n => calls.filter(c => c[0] === n), hash: async h => { await page.evaluate(x => (location.hash = x), h); await page.waitForTimeout(900); } };
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
try {
  for (const [name, viewport, touch] of [['ordinateur', { width: 1536, height: 730 }, false], ['téléphone', { width: 390, height: 844 }, true]]) {
    const x = await open(browser, viewport, touch), { page } = x;
    await page.locator('input[type=file]').nth(1).setInputFiles([PIC, PIC2]); await page.locator('.dims .wh input').first().waitFor(); await page.waitForFunction(() => /[1-9]/.test(document.querySelector('.pay b')?.textContent || ''));
    await page.locator('.dims .wh input').first().fill('30'); await page.locator('.qt button').first().click(); assert.equal(await page.locator('.qt input').inputValue(), '2');
    // La commande est gardée : quitter la page, recharger, reprendre au même endroit.
    await page.waitForTimeout(900); await x.hash('#/'); await page.reload(); await page.locator('.kept .go').click(); await page.waitForFunction(() => document.querySelectorAll('.th img').length === 2); assert.equal(await page.locator('.dims .wh input').first().inputValue(), '30', name);
    // L'envoi se coupe au deuxième fichier puis reprend la même demande.
    await page.locator('.pay .go').click(); await page.locator('.foot .go').click(); await page.locator('.foot .bad').waitFor(); await page.locator('.foot .go').click(); await page.waitForFunction(id => location.hash === '#/order/' + id, NEW);
    const made = x.named('dtf_create_order_v2'); assert.equal(made.length, 2); assert.equal(made[0][1].p_request, made[1][1].p_request, 'jamais deux commandes'); assert.equal(x.named('dtf_submit_order_v2').length, 1); assert.equal(made[1][1].p_files[1].w, 30);
    // Suivi, code de retrait, annulation, message.
    await x.hash('#/order/' + x.orders.find(o => o.code === 214).id); await page.getByText('65%').first().waitFor();
    await x.hash('#/order/' + x.orders.find(o => o.code === 209).id); await page.getByText('12345 67890').first().waitFor();
    const fresh = x.orders.find(o => o.code === 212); await x.hash('#/order/' + fresh.id); await page.locator('.two .red').click(); await page.locator('.cx .film button').focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(500); assert.deepEqual(x.named('dtf_client_cancel_new').map(c => c[1].p_order), [fresh.id]); await page.locator('.keep').click();
    await x.hash('#/chat'); await page.locator('.say input').fill('bonjour'); await page.locator('.say input').press('Enter'); await page.waitForTimeout(400); assert.equal(x.named('dtf_messages')[0][1].body, 'bonjour');
    for (const h of ['#/archive', '#/rewards', '#/account', '#/notifications', '#/box', '#/shop', '#/product']) await x.hash(h);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ' : rien ne dépasse'); assert.deepEqual(x.errors, [], name); console.log('ok', name);
  }
} finally { await browser.close(); server.close(); }
