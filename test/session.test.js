'use strict';

// Üretildi: tools/backend_stub.py — kimlik testleri hazır; sözleşme / iş kuralı / sahiplik / performans testlerini yaz
// (todo olanları gerçek teste çevir — altın örnek templates/node_backend_example/test/notes.test.js).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test, before, after } = require('node:test');
const { setup } = require('./helpers');

/** @type {Awaited<ReturnType<typeof setup>>} */
let t;
before(async () => {
  t = await setup();
  t.deps.verifier = withProviders(t.deps.verifier);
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

/** Sahte doğrulayıcıya sağlayıcı ekler: token "test:<uid>:<provider>" → sign_in_provider */
function withProviders(base) {
  return {
    async verify(token, opts) {
      const [kind, uid, provider] = token.split(':');
      if (kind === 'test' && provider) {
        return { uid, email: `${uid}@x.com`, email_verified: true, exp: Math.floor(Date.now() / 1000) + 3600, firebase: { sign_in_provider: provider } };
      }
      return base.verify(token, opts);
    },
  };
}

const APPLE = 'test:apple1:apple.com'; // 20+ karakter (şema alt sınırı)
const GOOGLE = 'test:google1:google.com';

test('POST /auth/apple sözleşmeye uyar; kullanıcı oluşur, access_token = verilen token', async () => {
  const r = await t.request('POST', '/auth/apple', { body: { identity_token: APPLE } });
  assert.equal(r.status, 200);
  assertShape(r.body.data, fixture('auth_token.json'));
  assert.equal(r.body.data.access_token, APPLE);
  assert.equal(r.body.data.refresh_token, '');
  const u = await t.deps.db.one("SELECT auth_provider FROM users WHERE firebase_uid = 'apple1'");
  assert.equal(u.auth_provider, 'apple');
});

test('POST /auth/google sözleşmeye uyar; ikinci giriş aynı kullanıcıyı verir', async () => {
  for (let i = 0; i < 2; i += 1) {
    const r = await t.request('POST', '/auth/google', { body: { id_token: GOOGLE } });
    assert.equal(r.status, 200);
    assertShape(r.body.data, fixture('auth_token.json'));
  }
  const n = await t.deps.db.one("SELECT COUNT(*) AS n FROM users WHERE firebase_uid = 'google1'");
  assert.equal(Number(n.n), 1);
});

test('sağlayıcı uyuşmazlığı → 422 PROVIDER_MISMATCH', async () => {
  const a = await t.request('POST', '/auth/apple', { body: { identity_token: GOOGLE } });
  assert.equal(a.status, 422);
  assert.equal(a.body.code, 'PROVIDER_MISMATCH');
  const g = await t.request('POST', '/auth/google', { body: { id_token: APPLE } });
  assert.equal(g.status, 422);
  assert.equal(g.body.code, 'PROVIDER_MISMATCH');
});

test('geçersiz / süresi geçmiş token → 401, doğrulayıcı çökerse 503', async () => {
  const bad = await t.request('POST', '/auth/google', { body: { id_token: 'bu-gecersiz-bir-token-degeri' } });
  assert.equal(bad.status, 401);
  assert.equal(bad.body.code, 'UNAUTHORIZED');
  const prev = t.deps.verifier;
  t.deps.verifier = { verify: async () => { throw Object.assign(new Error('ağ'), { code: 'app/network-error' }); } };
  const down = await t.request('POST', '/auth/google', { body: { id_token: GOOGLE } });
  assert.equal(down.status, 503);
  t.deps.verifier = prev;
});

test('doğrulama: eksik / kısa / fazla alan → 422', async () => {
  assert.equal((await t.request('POST', '/auth/apple', { body: {} })).status, 422);
  assert.equal((await t.request('POST', '/auth/apple', { body: { identity_token: 'kisa' } })).status, 422);
  assert.equal((await t.request('POST', '/auth/google', { body: { id_token: GOOGLE, is_admin: true } })).status, 422);
  assert.equal((await t.request('POST', '/auth/google', { body: { id_token: 'x'.repeat(5000) } })).status, 422);
});

test('silinen hesap: bekleme süresindeyse geri gelir, kalıcıysa 401 ACCOUNT_DELETED', async () => {
  await t.request('POST', '/auth/google', { body: { id_token: 'test:gone1:google.com' } });
  await t.deps.db.run("UPDATE users SET deleted_at = UTC_TIMESTAMP(3), purge_after = DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 3 DAY) WHERE firebase_uid = 'gone1'");
  const back = await t.request('POST', '/auth/google', { body: { id_token: 'test:gone1:google.com' } });
  assert.equal(back.status, 200);
  assert.equal((await t.deps.db.one("SELECT deleted_at FROM users WHERE firebase_uid = 'gone1'")).deleted_at, null);
  await t.deps.db.run("UPDATE users SET deleted_at = UTC_TIMESTAMP(3), purge_after = NULL WHERE firebase_uid = 'gone1'");
  const gone = await t.request('POST', '/auth/google', { body: { id_token: 'test:gone1:google.com' } });
  assert.equal(gone.status, 401);
  assert.equal(gone.body.code, 'ACCOUNT_DELETED');
});

test('POST /auth/logout kimlik ister', async () => {
  assert.equal((await t.request('POST', '/auth/logout')).status, 401);
});

test('POST /auth/logout: data null, idempotent, veri yazmaz', async () => {
  for (let i = 0; i < 2; i += 1) {
    const r = await t.request('POST', '/auth/logout', { token: 'test:out1' });
    assert.equal(r.status, 200);
    assert.equal(r.body.data, null);
  }
  assert.equal((await t.request('POST', '/auth/logout', { token: 'expired' })).status, 401);
});

test('POST /auth/apple hız sınırı: dakikada en çok 20', async () => {
  let last = 0;
  for (let i = 0; i < 25; i += 1) last = (await t.request('POST', '/auth/apple', { body: { identity_token: 'kisa' } })).status;
  assert.equal(last, 429);
});
