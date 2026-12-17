'use strict';

// Cüzdan modülü testi: sözleşme (mock alanları), kimlik, doğrulama, token kuralları, satın alma, sahiplik, performans.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { test, before, after } = require('node:test');
const { setup } = require('./helpers');
const {
  FREE_DAILY_TOKENS, PLAN_MONTHLY_TOKENS, PLAN_WEEKLY_TOKENS, PRO_DAILY_FAST_MESSAGES, FREE_DAILY_MESSAGES, FREE_DAILY_PHOTOS, FREE_TOTAL_IMAGES,
  VOICE_WEEKLY_SECONDS, VOICE_MONTHLY_SECONDS, VOICE_YEARLY_SECONDS, VOICE_TRIAL_SECONDS, PLAN_YEARLY_TOKENS, TRIAL_TOKENS,
} = require('../src/modules/wallet/service');

/** Sahte RevenueCat: testler abone durumunu `rc.sub` ile değiştirir */
const rc = {
  enabled: false,
  sub: { entitlements: {}, non_subscriptions: {} },
  getSubscriber: async () => rc.sub,
  deleteSubscriber: async () => {},
};

/** @type {Awaited<ReturnType<typeof setup>>} */
let t;
before(async () => {
  t = await setup({ overrides: { revenueCat: rc } });
});
after(() => t.close());

/** test/fixtures/<ad> — Flutter mock'unun `data` alanı */
function fixture(name) {
  return JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8')).data;
}

/** Mock JSON'daki her alan yanıtta aynı tipte var mı (Flutter modeli bunu okur) */
function assertShape(actual, mock, where = 'data') {
  if (mock === null || mock === undefined) return;
  if (Array.isArray(mock)) {
    assert.ok(Array.isArray(actual), `${where} liste olmalı`);
    if (mock.length && actual.length) assertShape(actual[0], mock[0], `${where}[0]`);
    return;
  }
  if (typeof mock === 'object') {
    for (const k of Object.keys(mock)) {
      assert.ok(actual && k in actual, `${where}.${k} yanıtta yok`);
      assertShape(actual[k], mock[k], `${where}.${k}`);
    }
    return;
  }
  if (actual !== null) assert.equal(typeof actual, typeof mock, `${where} tipi`);
}

/** İlk istekle kullanıcıyı oluşturur, satırını döner */
async function userOf(uid) {
  await t.request('GET', '/me/billing', { token: `test:${uid}` });
  return t.deps.db.one('SELECT id, locale FROM users WHERE firebase_uid = ?', [uid]);
}

const tok = (uid) => ({ token: `test:${uid}` });

test('GET /me/billing kimlik ister', async () => {
  assert.equal((await t.request('GET', '/me/billing')).status, 401);
});

test('GET /me/billing sözleşmeye uyar; yeni kullanıcı ücretsiz günlük hakla başlar', async () => {
  const r = await t.request('GET', '/me/billing', tok('c1'));
  assert.equal(r.status, 200);
  assertShape(r.body.data, fixture('billing_overview.json'));
  assert.equal(r.body.data.plan, 'free');
  assert.equal(r.body.data.token_balance, FREE_DAILY_TOKENS);
  assert.equal(r.body.data.store, 'App Store');
  assert.equal(r.body.data.renews_at, null);
  assert.deepEqual(r.body.data.purchases, []);
});

test('GET /billing/products kimlik ister', async () => {
  assert.equal((await t.request('GET', '/billing/products')).status, 401);
});

test('GET /billing/products sözleşmeye uyar; sıralı, yer tutucu fiyatlı, ikinci istek önbellekten', async () => {
  const r = await t.request('GET', '/billing/products', tok('c2'));
  assert.equal(r.status, 200);
  assertShape(r.body.data, fixture('billing_products.json'));
  const items = r.body.data.items;
  // Fiyatlandırma v3: paywall'da yıllık (3 gün deneme) + haftalık; aylık katalogda; token paketleri ek satın alma
  assert.deepEqual(items.map((p) => p.id), [
    'getchaty_premium_yearly', 'getchaty_premium_weekly', 'getchaty_premium_monthly', 'getchaty_tokens_100', 'getchaty_tokens_500', 'getchaty_tokens_1500',
  ]);
  assert.deepEqual(items.map((p) => p.kind), ['annual_plan', 'weekly_plan', 'monthly_plan', 'token_pack', 'token_pack', 'token_pack']);
  assert.deepEqual(items.map((p) => p.price_value), [2999.99, 249.99, 449.99, 79.99, 349.99, 899.99]);
  assert.deepEqual(items.map((p) => p.token_amount), [PLAN_YEARLY_TOKENS, PLAN_WEEKLY_TOKENS, PLAN_MONTHLY_TOKENS, 100, 500, 1500]);
  assert.deepEqual(items.map((p) => p.voice_minutes), [30, 15, 45, null, null, null]);
  assert.deepEqual(items.map((p) => p.trial_days), [3, null, null, null, null, null]);
  assert.equal(items[0].savings_percent, 77);
  assert.ok(items[0].monthly_equivalent_label);
  assert.equal(r.body.data.next_cursor, null);
});

test('ürün başlığı kullanıcı diline göre (yoksa en)', async () => {
  const u = await userOf('c3');
  await t.deps.db.run("UPDATE users SET locale = 'de' WHERE id = ?", [u.id]);
  t.deps.cache.invalidate?.('billing_products');
  const de = await t.request('GET', '/billing/products', tok('c3'));
  assert.equal(de.body.data.items[1].title, 'Wöchentlich');
  await t.deps.db.run("UPDATE users SET locale = 'xx' WHERE id = ?", [u.id]);
  const xx = await t.request('GET', '/billing/products', tok('c3'));
  assert.equal(xx.body.data.items[1].title, 'Weekly');
});

test('harcama: free → plan → purchased sırası, defter satırı, yetmezse 402', async () => {
  const u = await userOf('s1');
  const user = { id: u.id, locale: u.locale };
  await t.deps.db.run('UPDATE token_wallets SET purchased_balance = 5 WHERE user_id = ?', [u.id]);
  const after1 = await t.deps.wallet.spend(user, 12, { reason: 'chat', refId: 'm1' });
  assert.equal(after1, 3); // 10 + 5 - 12
  const w = await t.deps.db.one('SELECT free_balance, purchased_balance FROM token_wallets WHERE user_id = ?', [u.id]);
  assert.equal(w.free_balance, 0);
  assert.equal(w.purchased_balance, 3);
  const led = await t.deps.db.one("SELECT delta, reason, ref_id FROM token_ledger WHERE user_id = ? AND reason = 'chat'", [u.id]);
  assert.deepEqual({ ...led }, { delta: -12, reason: 'chat', ref_id: 'm1' });
  await assert.rejects(() => t.deps.wallet.spend(user, 4, { reason: 'image' }), (/** @type {any} */ e) => e.status === 402 && e.code === 'INSUFFICIENT_TOKENS' && /4 token/.test(e.message));
  assert.equal(await t.deps.wallet.balance(user), 3); // başarısız harcama bakiyeyi değiştirmez
});

test('iade purchased_balance’a yazılır ve deftere +delta düşer', async () => {
  const u = await userOf('r1');
  const user = { id: u.id, locale: u.locale };
  await t.deps.wallet.spend(user, 4, { reason: 'image', refId: 'j1' });
  await t.deps.wallet.refund(user, 4, { reason: 'image', refId: 'j1' });
  assert.equal(await t.deps.wallet.balance(user), FREE_DAILY_TOKENS);
  const w = await t.deps.db.one('SELECT purchased_balance FROM token_wallets WHERE user_id = ?', [u.id]);
  assert.equal(w.purchased_balance, 4);
  const led = await t.deps.db.one("SELECT delta FROM token_ledger WHERE user_id = ? AND reason = 'refund'", [u.id]);
  assert.equal(led.delta, 4);
});

test('ücretsiz günlük hak her UTC gün 10’a tamamlanır', async () => {
  const u = await userOf('d1');
  const user = { id: u.id, locale: u.locale };
  await t.deps.wallet.spend(user, 7, { reason: 'chat' });
  assert.equal(await t.deps.wallet.balance(user), 3);
  await t.deps.db.run("UPDATE token_wallets SET free_refilled_on = '2020-01-01' WHERE user_id = ?", [u.id]);
  assert.equal(await t.deps.wallet.balance(user), FREE_DAILY_TOKENS);
});

test('Pro: plan hakkı dönemde bir kez verilir, plan = pro, mağaza entitlement’tan', async () => {
  const u = await userOf('p1');
  const exp = new Date(Date.now() + 200 * 86_400_000);
  await t.deps.db.run("INSERT INTO entitlements (user_id, entitlement, product_id, store, expires_at) VALUES (?, 'premium', 'getchaty_premium_yearly', 'PLAY_STORE', ?)", [u.id, exp]);
  const r = await t.request('GET', '/me/billing', tok('p1'));
  assert.equal(r.body.data.plan, 'pro');
  assert.equal(r.body.data.store, 'Google Play');
  assert.equal(r.body.data.renews_at, exp.toISOString());
  assert.equal(r.body.data.trial_ends_at, null);
  assert.equal(r.body.data.token_balance, FREE_DAILY_TOKENS + PLAN_YEARLY_TOKENS);
  const again = await t.request('GET', '/me/billing', tok('p1'));
  assert.equal(again.body.data.token_balance, FREE_DAILY_TOKENS + PLAN_YEARLY_TOKENS); // ikinci çağrı yeniden vermez
});

test('Pro deneme: dönem ≤ 7 gün → trial_ends_at dolu, 100 token', async () => {
  const u = await userOf('p2');
  const exp = new Date(Date.now() + 3 * 86_400_000);
  await t.deps.db.run("INSERT INTO entitlements (user_id, entitlement, product_id, store, expires_at) VALUES (?, 'premium', 'getchaty_premium_yearly', 'APP_STORE', ?)", [u.id, exp]);
  const r = await t.request('GET', '/me/billing', tok('p2'));
  assert.equal(r.body.data.trial_ends_at, exp.toISOString());
  assert.equal(r.body.data.token_balance, FREE_DAILY_TOKENS + 100);
});

test('Pro bitince plan hakkı sıfırlanır', async () => {
  const u = await userOf('p3');
  await t.deps.db.run("INSERT INTO entitlements (user_id, entitlement, product_id, store, expires_at) VALUES (?, 'premium', 'x', 'APP_STORE', ?)", [u.id, new Date(Date.now() + 90 * 86_400_000)]);
  await t.request('GET', '/me/billing', tok('p3'));
  await t.deps.db.run('DELETE FROM entitlements WHERE user_id = ?', [u.id]);
  const r = await t.request('GET', '/me/billing', tok('p3'));
  assert.equal(r.body.data.plan, 'free');
  assert.equal(r.body.data.token_balance, FREE_DAILY_TOKENS);
});

test('chargeText: ücretsizde token düşmez, 1 mesaj hakkı; Pro’da model token_cost’u, hızlı modelde 0 ve günlük sınırdan sonra 429', async () => {
  const f = await userOf('t1');
  assert.equal(await t.deps.wallet.chargeText({ id: f.id, locale: f.locale }, { token_cost: 3 }, { reason: 'chat', refId: 'a' }), 0);
  assert.equal(await t.deps.wallet.balance({ id: f.id }), FREE_DAILY_TOKENS);
  const used = await t.deps.db.one("SELECT COUNT(*) AS n FROM free_usage WHERE user_id = ? AND kind = 'message'", [f.id]);
  assert.equal(Number(used.n), 1);

  const p = await userOf('t2');
  await t.deps.db.run("INSERT INTO entitlements (user_id, entitlement, product_id, store, expires_at) VALUES (?, 'premium', 'x', 'APP_STORE', ?)", [p.id, new Date(Date.now() + 90 * 86_400_000)]);
  const user = { id: p.id, locale: p.locale };
  const start = await t.deps.wallet.balance(user);
  assert.equal(await t.deps.wallet.chargeText(user, { token_cost: 4 }, { reason: 'chat', refId: 'b' }), 4);
  assert.equal(await t.deps.wallet.balance(user), start - 4);
  assert.equal(await t.deps.wallet.chargeText(user, { token_cost: 0 }, { reason: 'chat', refId: 'c' }), 0);
  assert.equal(await t.deps.wallet.balance(user), start - 4);
  await t.seedRows('token_ledger', PRO_DAILY_FAST_MESSAGES - 1, () => ({ user_id: p.id, delta: 0, reason: 'chat', ref_id: 'x' }));
  await assert.rejects(() => t.deps.wallet.chargeText(user, { token_cost: 0 }, { reason: 'chat' }), (/** @type {any} */ e) => e.status === 429 && e.code === 'DAILY_LIMIT');
  // sınır yalnız hızlı modellerde; token'lı model devam eder
  assert.equal(await t.deps.wallet.chargeText(user, { token_cost: 1 }, { reason: 'chat', refId: 'd' }), 1);
});

test('POST /billing/purchases kimlik ister', async () => {
  assert.equal((await t.request('POST', '/billing/purchases')).status, 401);
});

test('POST /billing/purchases doğrulama: eksik / fazla alan 422, bilinmeyen ürün 422 UNKNOWN_PRODUCT', async () => {
  assert.equal((await t.request('POST', '/billing/purchases', { ...tok('v1'), body: {} })).status, 422);
  assert.equal((await t.request('POST', '/billing/purchases', { ...tok('v1'), body: { product_id: 'x'.repeat(65) } })).status, 422);
  assert.equal((await t.request('POST', '/billing/purchases', { ...tok('v1'), body: { product_id: 'getchaty_tokens_100', user_id: 'başkası' } })).status, 422);
  const r = await t.request('POST', '/billing/purchases', { ...tok('v1'), body: { product_id: 'yok_boyle_urun' } });
  assert.equal(r.status, 422);
  assert.equal(r.body.code, 'UNKNOWN_PRODUCT');
});

test('POST /billing/purchases ve /restore: RevenueCat yoksa 503 BILLING_NOT_CONFIGURED', async () => {
  rc.enabled = false;
  const a = await t.request('POST', '/billing/purchases', { ...tok('n1'), body: { product_id: 'getchaty_tokens_100' } });
  assert.equal(a.status, 503);
  assert.equal(a.body.code, 'BILLING_NOT_CONFIGURED');
  const b = await t.request('POST', '/billing/restore', { ...tok('n1'), body: {} });
  assert.equal(b.status, 503);
  assert.equal(b.body.code, 'BILLING_NOT_CONFIGURED');
});

test('POST /billing/purchases sözleşmeye uyar; token yalnızca doğrulanmış işlemden, aynı işlem bir kez', async () => {
  rc.enabled = true;
  rc.sub = { entitlements: {}, non_subscriptions: { getchaty_tokens_100: [{ id: 'rcid1', store_transaction_id: 'tx-100-a', store: 'APP_STORE', purchase_date: '2026-10-01T00:00:00Z' }] } };
  const body = { product_id: 'getchaty_tokens_100' };
  const r = await t.request('POST', '/billing/purchases', { ...tok('b1'), body });
  assert.equal(r.status, 200);
  assertShape(r.body.data, fixture('billing_overview.json'));
  assert.equal(r.body.data.token_balance, FREE_DAILY_TOKENS + 100);
  assert.equal(r.body.data.purchases.length, 1);
  assert.equal(r.body.data.purchases[0].token_amount, 100);
  assert.ok(r.body.data.purchases[0].title.includes('100'));
  const again = await t.request('POST', '/billing/purchases', { ...tok('b1'), body });
  assert.equal(again.body.data.token_balance, FREE_DAILY_TOKENS + 100);
  assert.equal(again.body.data.purchases.length, 1);
  const led = await t.deps.db.query("SELECT delta FROM token_ledger WHERE reason = 'purchase'");
  assert.equal(led.length, 1);
  // RevenueCat'te işlem yoksa istemci ne derse desin token verilmez
  rc.sub = { entitlements: {}, non_subscriptions: {} };
  const fake = await t.request('POST', '/billing/purchases', { ...tok('b2'), body: { product_id: 'getchaty_tokens_1500' } });
  assert.equal(fake.body.data.token_balance, FREE_DAILY_TOKENS);
});

test('RevenueCat hatası → 503 BILLING_UNAVAILABLE', async () => {
  rc.enabled = true;
  const orig = rc.getSubscriber;
  rc.getSubscriber = async () => { throw new Error('rc down'); };
  const r = await t.request('POST', '/billing/restore', { ...tok('e1'), body: {} });
  rc.getSubscriber = orig;
  assert.equal(r.status, 503);
  assert.equal(r.body.code, 'BILLING_UNAVAILABLE');
});

test('POST /billing/restore kimlik ister', async () => {
  assert.equal((await t.request('POST', '/billing/restore')).status, 401);
});

test('POST /billing/restore sözleşmeye uyar; last_restore_at yazılır, abonelik yansır', async () => {
  rc.enabled = true;
  rc.sub = { entitlements: { premium: { expires_date: new Date(Date.now() + 40 * 86_400_000).toISOString(), product_identifier: 'getchaty_premium_monthly', store: 'PLAY_STORE' } }, non_subscriptions: {} };
  const r = await t.request('POST', '/billing/restore', { ...tok('rs1'), body: {} });
  assert.equal(r.status, 200);
  assertShape(r.body.data, fixture('billing_overview.json'));
  assert.equal(r.body.data.plan, 'pro');
  assert.equal(r.body.data.store, 'Google Play');
  assert.ok(r.body.data.last_restore_at);
  assert.equal((await t.request('GET', '/me/billing', tok('rs1'))).body.data.last_restore_at, r.body.data.last_restore_at);
});

test('sahiplik: başkasının satın almaları / bakiyesi görünmez', async () => {
  rc.enabled = true;
  rc.sub = { entitlements: {}, non_subscriptions: { getchaty_tokens_500: [{ id: 'rcid9', store_transaction_id: 'tx-500-own', store: 'APP_STORE', purchase_date: '2026-10-01T00:00:00Z' }] } };
  await t.request('POST', '/billing/purchases', { ...tok('own'), body: { product_id: 'getchaty_tokens_500' } });
  const intruder = await t.request('GET', '/me/billing', tok('intruder'));
  assert.deepEqual(intruder.body.data.purchases, []);
  assert.equal(intruder.body.data.token_balance, FREE_DAILY_TOKENS);
  assert.equal(JSON.stringify(intruder.body).includes('tx-500-own'), false);
});

test('yanıt gizli alan sızdırmaz (user_id / firebase_uid yok)', async () => {
  const r = await t.request('GET', '/me/billing', tok('leak'));
  const s = JSON.stringify(r.body.data);
  assert.equal(/user_id|firebase_uid|email/.test(s), false);
});

test('performans: GET /me/billing (2000+ satın alma / defter satırı) ve /billing/products', async () => {
  await t.request('GET', '/me/billing', tok('perf'));
  const { id } = await t.deps.db.one('SELECT id FROM users WHERE firebase_uid = ?', ['perf']);
  const other = (await userOf('perf2')).id;
  const now = Date.now();
  for (const uid of [id, other]) {
    await t.seedRows('purchases', 1000, (i) => ({ id: randomUUID(), user_id: uid, product_id: 'getchaty_tokens_100', store_transaction_id: randomUUID(), store: 'APP_STORE', created_at: new Date(now - i * 1000) }));
    await t.seedRows('token_ledger', 1000, (i) => ({ user_id: uid, delta: -1, reason: 'chat', ref_id: `m${i}`, created_at: new Date(now - i * 1000) }));
  }
  const p = await t.perf('GET', '/me/billing', { token: 'test:perf' });
  assert.ok(p.p95 <= 120, `p95 ${p.p95}`);
  assert.ok(p.maxQueries <= 6, `${p.maxQueries} sorgu`); // +1: bugünkü ücretsiz mesaj sayımı (indeksli COUNT)
  assert.ok(p.bytes <= 60_000, `${p.bytes} bayt`);
  const q = await t.perf('GET', '/billing/products', { token: 'test:perf' });
  assert.ok(q.p95 <= 120 && q.maxQueries <= 5 && q.bytes <= 60_000);
});

/** Ücretsiz hak sayısı */
const usedOf = async (uid, kind) => Number((await t.deps.db.one('SELECT COUNT(*) AS n FROM free_usage WHERE user_id = ? AND kind = ?', [uid, kind])).n);

test('ücretsiz haklar: günde 15 mesaj / 2 fotoğraf (402, UTC gün değişince yenilenir); toplam 2 görsel (403, yenilenmez)', async () => {
  const u = await userOf('q1');
  const user = { id: u.id, locale: u.locale };
  for (const [kind, limit] of [['message', FREE_DAILY_MESSAGES], ['photo', FREE_DAILY_PHOTOS]]) {
    assert.equal(await t.deps.wallet.useFree(user, kind, { n: limit }), true);
    await assert.rejects(() => t.deps.wallet.useFree(user, kind), (/** @type {any} */ e) => e.status === 402 && e.code === 'FREE_LIMIT_REACHED');
    assert.equal(await usedOf(u.id, kind), limit);
  }
  assert.equal(await t.deps.wallet.useFree(user, 'image', { n: FREE_TOTAL_IMAGES }), true);
  await assert.rejects(() => t.deps.wallet.useFree(user, 'image'), (/** @type {any} */ e) => e.status === 403 && e.code === 'PREMIUM_REQUIRED');
  assert.equal(FREE_DAILY_MESSAGES, 15);
  assert.equal(FREE_DAILY_PHOTOS, 2);
  assert.equal(FREE_TOTAL_IMAGES, 2);
  await t.deps.db.run('UPDATE free_usage SET created_at = created_at - INTERVAL 1 DAY WHERE user_id = ?', [u.id]);
  assert.equal(await t.deps.wallet.useFree(user, 'message'), true);
  await assert.rejects(() => t.deps.wallet.useFree(user, 'image'), (/** @type {any} */ e) => e.status === 403);
});

test('haftalık plan: her yenilemede 200 token (ay değişmeden de), deneme sayılmaz; aylık 800; plan_period ve ses kotası', async () => {
  const u = await userOf('wk1');
  const exp1 = new Date(Date.now() + 6 * 86_400_000);
  await t.deps.db.run("INSERT INTO entitlements (user_id, entitlement, product_id, store, expires_at) VALUES (?, 'premium', 'getchaty_premium_weekly', 'APP_STORE', ?)", [u.id, exp1]);
  const before = (await t.deps.db.one('SELECT free_balance AS f, purchased_balance AS p FROM token_wallets WHERE user_id = ?', [u.id]));
  let r = (await t.request('GET', '/me/billing', tok('wk1'))).body.data;
  assert.equal(r.plan, 'pro');
  assert.equal(r.plan_period, 'weekly');
  assert.equal(r.trial_ends_at, null); // 7 günden kısa ama deneme değil
  assert.equal(r.token_balance, before.f + before.p + PLAN_WEEKLY_TOKENS);
  assert.equal(r.voice_seconds_limit, VOICE_WEEKLY_SECONDS);
  assert.equal(r.voice_seconds_left, VOICE_WEEKLY_SECONDS);
  // aynı dönemde harcanan hak yeniden verilmez
  await t.deps.wallet.spend({ id: u.id }, 50, { reason: 'test' });
  r = (await t.request('GET', '/me/billing', tok('wk1'))).body.data;
  assert.equal(r.token_balance, before.f + before.p + PLAN_WEEKLY_TOKENS - 50);
  // yenileme (yeni bitiş) → yeni dönem, plan hakkı 200'e döner (birikmez)
  await t.deps.db.run('UPDATE entitlements SET expires_at = ? WHERE user_id = ?', [new Date(exp1.getTime() + 7 * 86_400_000), u.id]);
  r = (await t.request('GET', '/me/billing', tok('wk1'))).body.data;
  const w = await t.deps.db.one('SELECT plan_balance FROM token_wallets WHERE user_id = ?', [u.id]);
  assert.equal(w.plan_balance, PLAN_WEEKLY_TOKENS);
  // ses kotası: 7 günlük pencere
  await t.deps.wallet.recordVoice({ id: u.id }, 300);
  r = (await t.request('GET', '/me/billing', tok('wk1'))).body.data;
  assert.equal(r.voice_seconds_left, VOICE_WEEKLY_SECONDS - 300);
  await t.deps.db.run('UPDATE voice_usage SET created_at = created_at - INTERVAL 8 DAY WHERE user_id = ?', [u.id]);
  assert.equal(await t.deps.wallet.voiceSecondsLeft({ id: u.id }), VOICE_WEEKLY_SECONDS);

  const m = await userOf('mo1');
  await t.deps.db.run("INSERT INTO entitlements (user_id, entitlement, product_id, store, expires_at) VALUES (?, 'premium', 'getchaty_premium_monthly', 'APP_STORE', ?)", [m.id, new Date(Date.now() + 25 * 86_400_000)]);
  const mr = (await t.request('GET', '/me/billing', tok('mo1'))).body.data;
  assert.equal(mr.plan_period, 'monthly');
  assert.equal(mr.voice_seconds_limit, VOICE_MONTHLY_SECONDS);
  assert.equal((await t.deps.db.one('SELECT plan_balance FROM token_wallets WHERE user_id = ?', [m.id])).plan_balance, PLAN_MONTHLY_TOKENS);
  // ücretsizde ses alanları null
  const f = (await t.request('GET', '/me/billing', tok('fr1'))).body.data;
  assert.equal(f.plan_period, null);
  assert.equal(f.voice_seconds_left, null);
  assert.equal(await t.deps.wallet.voiceSecondsLeft({ id: (await userOf('fr1')).id }), null);
});

test('GET /me/billing: ücretsizde bugün kalan mesaj hakkı (gün değişince 20), Pro’da null', async () => {
  const u = await userOf('q9');
  const user = { id: u.id, locale: u.locale };
  let r = await t.request('GET', '/me/billing', tok('q9'));
  assert.equal(r.body.data.messages_left, FREE_DAILY_MESSAGES);
  assert.equal(r.body.data.messages_limit, FREE_DAILY_MESSAGES);
  await t.deps.wallet.useFree(user, 'message', { n: 8 });
  await t.deps.wallet.useFree(user, 'photo');
  r = await t.request('GET', '/me/billing', tok('q9'));
  assert.equal(r.body.data.messages_left, FREE_DAILY_MESSAGES - 8);
  await t.deps.db.run('UPDATE free_usage SET created_at = created_at - INTERVAL 1 DAY WHERE user_id = ?', [u.id]);
  r = await t.request('GET', '/me/billing', tok('q9'));
  assert.equal(r.body.data.messages_left, FREE_DAILY_MESSAGES);
  await t.deps.db.run("INSERT INTO entitlements (user_id, entitlement, product_id, store, expires_at) VALUES (?, 'premium', 'x', 'APP_STORE', ?)", [u.id, new Date(Date.now() + 90 * 86_400_000)]);
  r = await t.request('GET', '/me/billing', tok('q9'));
  assert.equal(r.body.data.messages_left, null);
  assert.equal(r.body.data.messages_limit, null);
});

test('ücretsiz araç denemesi ömür boyu 1 (gün değişse de 403 PREMIUM_REQUIRED); her araç ayrı; kind null → yalnız Pro', async () => {
  const u = await userOf('q2');
  const user = { id: u.id, locale: u.locale };
  for (const kind of ['compare', 'web_page', 'youtube', 'file_analysis', 'file_translation', 'image_transform', 'mission']) {
    assert.equal(await t.deps.wallet.useFree(user, kind), true, kind);
  }
  await t.deps.db.run('UPDATE free_usage SET created_at = created_at - INTERVAL 30 DAY WHERE user_id = ?', [u.id]);
  await assert.rejects(() => t.deps.wallet.useFree(user, 'youtube'), (/** @type {any} */ e) => e.status === 403 && e.code === 'PREMIUM_REQUIRED');
  await assert.rejects(() => t.deps.wallet.useFree(user, null), (/** @type {any} */ e) => e.status === 403 && e.code === 'PREMIUM_REQUIRED');
});

test('iade ücretsiz hakkı ref ile geri verir (quotaRef: null → vermez); Pro’da hak sayılmaz', async () => {
  const u = await userOf('q3');
  const user = { id: u.id, locale: u.locale };
  await t.deps.wallet.useFree(user, 'image', { refId: 'job-1' });
  await t.deps.wallet.refund(user, 0, { reason: 'x', refId: 'job-1', quotaRef: null });
  assert.equal(await usedOf(u.id, 'image'), 1);
  await t.deps.wallet.refund(user, 0, { reason: 'x', refId: 'job-1' });
  assert.equal(await usedOf(u.id, 'image'), 0);
  assert.equal(await t.deps.wallet.balance(user), FREE_DAILY_TOKENS); // token iadesi yok (0)

  await t.deps.db.run("INSERT INTO entitlements (user_id, entitlement, product_id, store, expires_at) VALUES (?, 'premium', 'x', 'APP_STORE', ?)", [u.id, new Date(Date.now() + 90 * 86_400_000)]);
  for (let i = 0; i < 3; i += 1) assert.equal(await t.deps.wallet.useFree(user, 'image'), false);
  assert.equal(await usedOf(u.id, 'image'), 0);
});

test('eşzamanlı istekler ücretsiz hakkı aşamaz (cüzdan kilidi)', async () => {
  const u = await userOf('q4');
  const user = { id: u.id, locale: u.locale };
  const results = await Promise.allSettled(Array.from({ length: 5 }, () => t.deps.wallet.useFree(user, 'photo')));
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, FREE_DAILY_PHOTOS);
  assert.equal(await usedOf(u.id, 'photo'), FREE_DAILY_PHOTOS);
});

test('yıllık plan: 3 günlük denemede 100 token + 5 dk ses; sonra her ay 600 token + 30 dk ses', async () => {
  const u = await userOf('yr1');
  const trialEnd = new Date(Date.now() + 3 * 86_400_000);
  await t.deps.db.run("INSERT INTO entitlements (user_id, entitlement, product_id, store, expires_at) VALUES (?, 'premium', 'getchaty_premium_yearly', 'APP_STORE', ?)", [u.id, trialEnd]);
  let r = (await t.request('GET', '/me/billing', tok('yr1'))).body.data;
  assert.equal(r.plan_period, 'yearly');
  assert.ok(r.trial_ends_at);
  assert.equal(r.voice_seconds_limit, VOICE_TRIAL_SECONDS);
  assert.equal((await t.deps.db.one('SELECT plan_balance FROM token_wallets WHERE user_id = ?', [u.id])).plan_balance, TRIAL_TOKENS);
  // deneme bitti, yıllık abonelik başladı → yeni dönem
  await t.deps.db.run('UPDATE entitlements SET expires_at = ? WHERE user_id = ?', [new Date(Date.now() + 365 * 86_400_000), u.id]);
  r = (await t.request('GET', '/me/billing', tok('yr1'))).body.data;
  assert.equal(r.trial_ends_at, null);
  assert.equal(r.voice_seconds_limit, VOICE_YEARLY_SECONDS);
  assert.equal((await t.deps.db.one('SELECT plan_balance FROM token_wallets WHERE user_id = ?', [u.id])).plan_balance, PLAN_YEARLY_TOKENS);
});
