'use strict';

// Ekran uçları (E1): GET /me/bootstrap ve GET /home. Flutter mock'u yok → beklenen şekil tasarımdan.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test, before, after } = require('node:test');
const { setup } = require('./helpers');

/** @type {Awaited<ReturnType<typeof setup>>} */
let t;
before(async () => {
  t = await setup();
});
after(() => t.close());

/** Beklenen şemadaki her alan yanıtta aynı tipte var mı */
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

const BOOTSTRAP = {
  me: { id: '', name: '', plan: '', token_balance: 0, is_guest: false },
  billing: { plan: '', token_balance: 0, renews_at: null },
  entitlements: [],
  config: {
    free_daily_tokens: 0,
    costs: { image: 0, transform: 0, video_per_5s: 0, youtube: 0, file_analysis: 0, file_translation: 0, cover: 0 },
    max_upload_mb: 0,
    min_supported_build: 0,
  },
  models_etag: '',
};
const HOME = {
  me: { token_balance: 0, plan: '', name: '', avatar_thumb_url: null },
  featured_models: [],
  assistants: [],
  recent_chats: [],
  mission_templates: [],
};

/** Kullanıcı kimliği (ilk istekle oluşur) @param {string} uid */
async function userId(uid) {
  await t.request('GET', '/me', { token: `test:${uid}` });
  return (await t.deps.db.one('SELECT id FROM users WHERE firebase_uid = ?', [uid])).id;
}

test('GET /me/bootstrap kimlik ister', async () => {
  assert.equal((await t.request('GET', '/me/bootstrap')).status, 401);
});

test('GET /me/bootstrap sözleşmeye uyar ve GET /me ile aynı profili döner', async () => {
  const r = await t.request('GET', '/me/bootstrap', { token: 'test:hb-a' });
  assert.equal(r.status, 200);
  assertShape(r.body.data, BOOTSTRAP);
  const me = (await t.request('GET', '/me', { token: 'test:hb-a' })).body.data;
  assert.deepEqual(r.body.data.me, me);
  const d = r.body.data;
  assert.equal(d.billing.plan, me.plan);
  assert.equal(d.billing.token_balance, me.token_balance);
  assert.equal(d.billing.renews_at, null);
  assert.deepEqual(d.entitlements, []);
  assert.equal(d.config.costs.video_per_5s, 20);
  assert.equal(d.models_etag.length, 16);
});

test('GET /me/bootstrap: aktif hak varsa entitlements + renews_at dolar', async () => {
  const id = await userId('hb-pro');
  const exp = new Date(Date.now() + 30 * 86400_000);
  await t.deps.db.run(
    "INSERT INTO entitlements (user_id, entitlement, product_id, store, expires_at) VALUES (?, 'premium', 'p1', 'app_store', ?)", [id, exp]);
  const d = (await t.request('GET', '/me/bootstrap', { token: 'test:hb-pro' })).body.data;
  assert.deepEqual(d.entitlements, ['premium']);
  assert.equal(new Date(d.billing.renews_at).getTime(), exp.getTime());
});

test('GET /home kimlik ister', async () => {
  assert.equal((await t.request('GET', '/home')).status, 401);
});

test('GET /home sözleşmeye uyar; son sohbetler yalnızca kendisinin ve en çok 10', async () => {
  const mine = await userId('hh-a');
  const other = await userId('hh-b');
  for (let i = 0; i < 12; i++) {
    await t.deps.db.run('INSERT INTO chats (id, user_id, title, model_id, updated_at) VALUES (?, ?, ?, ?, ?)',
      [randomUUID(), mine, `Sohbet ${i}`, 'm1', new Date(Date.now() - i * 1000)]);
  }
  await t.deps.db.run('INSERT INTO chats (id, user_id, title, model_id) VALUES (?, ?, ?, ?)', [randomUUID(), other, 'Gizli', 'm1']);
  const r = await t.request('GET', '/home', { token: 'test:hh-a' });
  assert.equal(r.status, 200);
  assertShape(r.body.data, HOME);
  const d = r.body.data;
  assert.equal(d.recent_chats.length, 10);
  assert.equal(d.recent_chats[0].title, 'Sohbet 0');
  assert.ok(d.recent_chats.every((/** @type {any} */ c) => c.title !== 'Gizli'));
  assert.ok(d.assistants.length <= 8);
  assert.ok(d.mission_templates.length <= 6);
  assert.ok(d.featured_models.every((/** @type {any} */ m) => m.is_featured));
  const order = d.featured_models.map((/** @type {any} */ m) => m.featured_order);
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
});

test('sahiplik: GET /home başka kullanıcının sohbetini sızdırmaz', async () => {
  const owner = await userId('ho-a');
  await t.deps.db.run('INSERT INTO chats (id, user_id, title, model_id) VALUES (?, ?, ?, ?)', [randomUUID(), owner, 'Özel', 'm1']);
  const b = (await t.request('GET', '/home', { token: 'test:ho-b' })).body.data;
  assert.deepEqual(b.recent_chats, []);
});

test('performans: açılış ve ana ekran (eşzamanlı yük)', async () => {
  const uid = await userId('hp-perf');
  const other = await userId('hp-perf-other');
  for (const owner of [uid, other]) {
    await t.seedRows('chats', 2000, (i) => ({
      id: randomUUID(), user_id: owner, title: `Sohbet ${i}`, model_id: 'm1', updated_at: new Date(Date.now() - i * 1000),
    }));
  }
  for (const url of ['/me/bootstrap', '/home']) {
    const p = await t.perf('GET', url, { token: 'test:hp-perf', runs: 40, concurrency: 10 });
    assert.ok(p.p95 <= 300, `${url} p95 ${p.p95}`);
    // Ekran ucu 5–6 servisi birleştirir (profil + cüzdan transaction'ı + haklar + asistanlar…): sorgu sayısı sabit, veriyle büyümez
    assert.ok(p.maxQueries <= 16, `${url}: ${p.maxQueries} sorgu`);
    assert.ok(p.bytes <= 60_000, `${url}: ${p.bytes} bayt`);
  }
});
