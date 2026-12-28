// على الإنترنت بعد النشر: التصميم ينتقل من الاستوديو إلى موقع الزبائن. لا دخول إلى حساب ولا إرسال أي طلبية.
import assert from 'node:assert/strict'; import { chromium } from 'playwright-core';
const h = await fetch('https://debiebgraphicpro.com/bridge'); assert.match(h.headers.get('content-security-policy') || '', /frame-ancestors https:\/\/pro\.debiebgraphicpro\.com/); assert.equal(h.headers.get('x-frame-options'), null, 'الإطار مسموح للاستوديو');
const home = await fetch('https://debiebgraphicpro.com/'); assert.match(home.headers.get('content-security-policy') || '', /frame-ancestors 'self'/, 'باقي الموقع يبقى محمياً');
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage(); p.setDefaultTimeout(180000); await p.addInitScript(() => { window.__probe = (a) => { window.app = a; }; });
await p.goto(process.env.SITE || 'https://pro.debiebgraphicpro.com/', { waitUntil: 'domcontentloaded' }); await p.waitForFunction(() => window.app && app.S && app.src.house && app.S.mesh); await p.waitForTimeout(3000);
await p.locator('.go .btn').first().click(); await p.waitForTimeout(1500); await p.click('.top .btn'); await p.waitForTimeout(1500); await p.locator('.q1 button').nth(1).click(); await p.locator('button:has-text("أرسل التصميم مع الطلبية")').click();
await p.waitForURL('https://debiebgraphicpro.com/#/product');
const d = await p.evaluate(() => new Promise((ok, no) => { const r = indexedDB.open('dg-handoff', 1); r.onerror = () => no(r.error); r.onsuccess = () => { const q = r.result.transaction('d').objectStore('d').get('design'); q.onsuccess = () => ok(q.result && { product: q.result.product, files: q.result.files.map((f) => f.blob.size), mockups: q.result.mockups.length }); }; }));
assert.equal(d.product, 'tee'); assert.ok(d.files.length && d.files.every((n) => n > 1000) && d.mockups); await b.close(); console.log('التصميم وصل إلى موقع الزبائن على الإنترنت', JSON.stringify(d));
