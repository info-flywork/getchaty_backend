'use strict';

// Cüzdan modülü testi: sözleşme (mock alanları), kimlik, doğrulama, token kuralları, satın alma, sahiplik, performans.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { test, before, after } = require('node:test');
const { setup } = require('./helpers');
const {
  FREE_DAILY_TOKENS, PLAN_MONTHLY_TOKENS, PRO_DAILY_MESSAGE_CAP, FREE_DAILY_MESSAGES, FREE_DAILY_PHOTOS, FREE_DAILY_IMAGES,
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
  assert.deepEqual(items.map((p) => p.id), [
    'getchaty_premium_yearly', 'getchaty_premium_monthly', 'getchaty_tokens_100', 'getchaty_tokens_500', 'getchaty_tokens_1500',
  ]);
  assert.equal(items[0].trial_days, 3);
  assert.equal(items[0].savings_percent, 50);
  assert.ok(items[0].monthly_equivalent_label);
  assert.equal(items[1].monthly_equivalent_label, null);
  assert.equal(items[2].token_amount, 100);
  assert.equal(r.body.data.next_cursor, null);
});

test('ürün başlığı kullanıcı diline göre (yoksa en)', async () => {
  const u = await userOf('c3');
  await t.deps.db.run("UPDATE users SET locale = 'de' WHERE id = ?", [u.id]);
  t.deps.cache.invalidate?.('billing_products');
  const de = await t.request('GET', '/billing/products', tok('c3'));
  assert.equal(de.body.data.items[1].title, 'Monatlich');
  await t.deps.db.run("UPDATE users SET locale = 'xx' WHERE id = ?", [u.id]);
  const xx = await t.request('GET', '/billing/products', tok('c3'));
  assert.equal(xx.body.data.items[1].title, 'Monthly');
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
  assert.equal(r.body.data.token_balance, FREE_DAILY_TOKENS + PLAN_MONTHLY_TOKENS);
  const again = await t.request('GET', '/me/billing', tok('p1'));
  assert.equal(again.body.data.token_balance, FREE_DAILY_TOKENS + PLAN_MONTHLY_TOKENS); // ikinci çağrı yeniden vermez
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

test('chargeText: ücretsizde token düşmez, model fark etmeksizin 1 mesaj hakkı; Pro’da 0 ve günlük sınırdan sonra 429', async () => {
  const f = await userOf('t1');
  assert.equal(await t.deps.wallet.chargeText({ id: f.id, locale: f.locale }, { token_cost: 3 }, { reason: 'chat', refId: 'a' }), 0);
  assert.equal(await t.deps.wallet.balance({ id: f.id }), FREE_DAILY_TOKENS);
  const used = await t.deps.db.one("SELECT COUNT(*) AS n FROM free_usage WHERE user_id = ? AND kind = 'message'", [f.id]);
  assert.equal(Number(used.n), 1);

  const p = await userOf('t2');
  await t.deps.db.run("INSERT INTO entitlements (user_id, entitlement, product_id, store, expires_at) VALUES (?, 'premium', 'x', 'APP_STORE', ?)", [p.id, new Date(Date.now() + 90 * 86_400_000)]);
  const user = { id: p.id, locale: p.locale };
  assert.equal(await t.deps.wallet.chargeText(user, { token_cost: 5 }, { reason: 'chat', refId: 'b' }), 0);
  const free = await t.deps.db.one('SELECT free_balance FROM token_wallets WHERE user_id = ?', [p.id]);
  assert.equal(free.free_balance, FREE_DAILY_TOKENS);
  await t.seedRows('token_ledger', PRO_DAILY_MESSAGE_CAP - 1, () => ({ user_id: p.id, delta: 0, reason: 'chat', ref_id: 'x' }));
  await assert.rejects(() => t.deps.wallet.chargeText(user, { token_cost: 5 }, { reason: 'chat' }), (/** @type {any} */ e) => e.status === 429 && e.code === 'DAILY_LIMIT');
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

test('ücretsiz haklar: günde 20 mesaj / 2 fotoğraf / 1 görsel (402 FREE_LIMIT_REACHED), UTC gün değişince yenilenir', async () => {
  const u = await userOf('q1');
  const user = { id: u.id, locale: u.locale };
  for (const [kind, limit] of [['message', FREE_DAILY_MESSAGES], ['photo', FREE_DAILY_PHOTOS], ['image', FREE_DAILY_IMAGES]]) {
    assert.equal(await t.deps.wallet.useFree(user, kind, { n: limit }), true);
    await assert.rejects(() => t.deps.wallet.useFree(user, kind), (/** @type {any} */ e) => e.status === 402 && e.code === 'FREE_LIMIT_REACHED');
    assert.equal(await usedOf(u.id, kind), limit);
  }
  assert.equal(FREE_DAILY_MESSAGES, 20);
  assert.equal(FREE_DAILY_PHOTOS, 2);
  assert.equal(FREE_DAILY_IMAGES, 1);
  await t.deps.db.run('UPDATE free_usage SET created_at = created_at - INTERVAL 1 DAY WHERE user_id = ?', [u.id]);
  assert.equal(await t.deps.wallet.useFree(user, 'message'), true);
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
