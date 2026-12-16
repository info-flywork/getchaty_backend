'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { test, before, after } = require('node:test');
const { setup } = require('./helpers');

/** @type {Awaited<ReturnType<typeof setup>>} */
let t;
/** getUser sahtesi: testte Firebase providerData'sı buradan gelir */
let fbUser = { email: null, providerData: [{ providerId: 'google.com' }] };
before(async () => {
  t = await setup({
    config: { PUBLIC_BASE_URL: 'https://api.test' },
    overrides: {
      firebaseUsers: { delete: async () => {}, getUser: async () => fbUser },
    },
  });
});
after(() => t.close());

/** test/fixtures/<ad> — Flutter mock'unun `data` alanı */
function fixture(name) {
  const j = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8'));
  return 'data' in j && 'status' in j ? j.data : j;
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

const tok = (uid) => `test:${uid}:${uid}@ornek.com`;

test('kimlik: her uç 401 ister', async () => {
  for (const [m, u] of [['GET', '/me'], ['PATCH', '/me'], ['POST', '/me/sign-in-methods'], ['GET', '/me/notification-preferences'],
    ['PATCH', '/me/notification-preferences'], ['POST', '/me/interests'], ['DELETE', '/me']]) {
    assert.equal((await t.request(m, u)).status, 401, `${m} ${u}`);
  }
});

test('GET /me sözleşmeye uyar (mock alanları)', async () => {
  const r = await t.request('GET', '/me', { token: tok('shape') });
  assert.equal(r.status, 200);
  assertShape(r.body.data, fixture('me.json'));
  assert.equal(r.body.data.email, 'shape@ornek.com');
  assert.equal(r.body.data.sign_in_method, 'google');
  assert.deepEqual(r.body.data.linked_methods, ['google']);
  assert.equal(r.body.data.plan, 'free');
  assert.equal(r.body.data.chat_count, 0);
  assert.match(r.body.data.invite_url, /^https:\/\/api\.test\/davet\/[a-z2-7]{8}$/);
  // davet kodu kararlı
  assert.equal((await t.request('GET', '/me', { token: tok('shape') })).body.data.invite_url, r.body.data.invite_url);
});

test('GET /me: anonim misafir', async () => {
  await t.request('GET', '/me', { token: 'test:guest1' });
  await t.deps.db.run("UPDATE users SET auth_provider = 'anonymous', email = 'x@y.z' WHERE firebase_uid = 'guest1'");
  const r = await t.request('GET', '/me', { token: 'test:guest1' });
  assert.equal(r.body.data.is_guest, true);
  assert.equal(r.body.data.email, '');
  assert.deepEqual(r.body.data.linked_methods, []);
});

test('PATCH /me: ad, dil, bekleyen e-posta; güncel profil döner', async () => {
  const r = await t.request('PATCH', '/me', { token: tok('upd'), body: { name: '  Elif  ', language: 'en', email: 'yeni@ornek.com' } });
  assert.equal(r.status, 200);
  assertShape(r.body.data, fixture('me.json'));
  assert.equal(r.body.data.name, 'Elif');
  assert.equal(r.body.data.pending_email, 'yeni@ornek.com');
  assert.equal(r.body.data.email, 'upd@ornek.com');
  const row = await t.deps.db.one('SELECT locale FROM users WHERE firebase_uid = ?', ['upd']);
  assert.equal(row.locale, 'en');
});

test('PATCH /me doğrulama: boş, fazla alan, kötü dil / e-posta', async () => {
  for (const body of [{}, { name: '' }, { name: 'x'.repeat(61) }, { language: 'xx' }, { email: 'bozuk' }, { user_id: 'baska' }, { avatar_media_id: 'uuid-degil' }]) {
    assert.equal((await t.request('PATCH', '/me', { token: tok('val'), body })).status, 422, JSON.stringify(body));
  }
});

test('PATCH /me avatar: sahip olunmayan medya 404, null kaldırır, kendi medyası kabul', async () => {
  await t.request('GET', '/me', { token: tok('own') });
  await t.request('GET', '/me', { token: tok('other') });
  const own = await t.deps.db.one('SELECT id FROM users WHERE firebase_uid = ?', ['own']);
  const other = await t.deps.db.one('SELECT id FROM users WHERE firebase_uid = ?', ['other']);
  const mk = async (uid) => {
    const id = randomUUID();
    await t.deps.db.run('INSERT INTO media (id, user_id, kind, path_full, path_thumb, width, height, blurhash, bytes) VALUES (?, ?, ?, ?, ?, 1, 1, ?, 1)',
      [id, uid, 'avatars', `avatars/${id}-1080.webp`, `avatars/${id}-320.webp`, 'LEHV6nWB2yk8pyo0adR*.7kCMdnj']);
    return id;
  };
  const theirs = await mk(other.id);
  const mine = await mk(own.id);
  const bad = await t.request('PATCH', '/me', { token: tok('own'), body: { avatar_media_id: theirs } });
  assert.equal(bad.status, 404);
  assert.equal(bad.body.code ?? bad.body.error?.code ?? bad.body.data?.code, 'MEDIA_NOT_FOUND');
  const ok = await t.request('PATCH', '/me', { token: tok('own'), body: { avatar_media_id: mine } });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.data.avatar_media_id, mine);
  assert.match(ok.body.data.avatar_url, new RegExp(`${mine}-1080\\.webp$`));
  assert.match(ok.body.data.avatar_thumb_url, new RegExp(`${mine}-320\\.webp$`));
  const cleared = await t.request('PATCH', '/me', { token: tok('own'), body: { avatar_media_id: null } });
  assert.equal(cleared.body.data.avatar_media_id, null);
  assert.equal(cleared.body.data.avatar_thumb_url, null);
});

test('POST /me/sign-in-methods: bağlı yöntem döner, bağlı olmayan 409, email_password 422', async () => {
  fbUser = { email: null, providerData: [{ providerId: 'google.com' }, { providerId: 'apple.com' }] };
  const ok = await t.request('POST', '/me/sign-in-methods', { token: tok('link'), body: { method: 'apple' } });
  assert.equal(ok.status, 200);
  assertShape(ok.body.data, fixture('me_linked.json'));
  assert.deepEqual(ok.body.data.linked_methods.sort(), ['apple', 'google']);
  fbUser = { email: null, providerData: [{ providerId: 'google.com' }] };
  assert.equal((await t.request('POST', '/me/sign-in-methods', { token: tok('link'), body: { method: 'apple' } })).status, 409);
  assert.equal((await t.request('POST', '/me/sign-in-methods', { token: tok('link'), body: { method: 'email_password' } })).status, 422);
  assert.equal((await t.request('POST', '/me/sign-in-methods', { token: tok('link'), body: { method: 'apple', x: 1 } })).status, 422);
});

test('bildirim tercihleri: varsayılan, kısmi güncelleme, doğrulama', async () => {
  const g = await t.request('GET', '/me/notification-preferences', { token: tok('np') });
  assert.equal(g.status, 200);
  assertShape(g.body.data, fixture('notification_preferences.json'));
  assert.deepEqual(g.body.data, fixture('notification_preferences.json'));
  const p = await t.request('PATCH', '/me/notification-preferences', { token: tok('np'), body: { news_campaigns: true, reply_ready: false } });
  assert.equal(p.status, 200);
  assert.deepEqual(p.body.data, { enabled: true, reply_ready: false, image_done: true, low_tokens: true, news_campaigns: true });
  assert.deepEqual((await t.request('GET', '/me/notification-preferences', { token: tok('np') })).body.data, p.body.data);
  for (const body of [{}, { enabled: 'evet' }, { baska: true }]) {
    assert.equal((await t.request('PATCH', '/me/notification-preferences', { token: tok('np'), body })).status, 422);
  }
});

test('POST /me/interests: liste değişir, null döner, sınırlar', async () => {
  const r = await t.request('POST', '/me/interests', { token: tok('int'), body: { interests: ['sports', 'music', 'music'] } });
  assert.equal(r.status, 200);
  assert.equal(r.body.data, null);
  const u = await t.deps.db.one('SELECT id FROM users WHERE firebase_uid = ?', ['int']);
  const rows = await t.deps.db.query('SELECT interest FROM user_interests WHERE user_id = ? ORDER BY interest', [u.id]);
  assert.deepEqual(rows.map((x) => x.interest), ['music', 'sports']);
  await t.request('POST', '/me/interests', { token: tok('int'), body: { interests: ['art'] } });
  assert.equal((await t.deps.db.query('SELECT interest FROM user_interests WHERE user_id = ?', [u.id])).length, 1);
  assert.equal((await t.request('POST', '/me/interests', { token: tok('int'), body: { interests: [] } })).status, 200);
  assert.equal((await t.deps.db.query('SELECT interest FROM user_interests WHERE user_id = ?', [u.id])).length, 0);
  for (const body of [{ interests: ['Büyük'] }, { interests: Array.from({ length: 13 }, (_, i) => `a_${'b'.repeat(i + 1)}`) }, { interests: 'x' }, {}]) {
    assert.equal((await t.request('POST', '/me/interests', { token: tok('int'), body })).status, 422);
  }
});

test('sahiplik: ilgi alanları ve tercihler kullanıcıya özel', async () => {
  await t.request('POST', '/me/interests', { token: tok('ownerA'), body: { interests: ['secret_a'] } });
  await t.request('PATCH', '/me/notification-preferences', { token: tok('ownerA'), body: { enabled: false } });
  await t.request('POST', '/me/interests', { token: tok('intruder'), body: { interests: ['other'] } });
  const a = await t.deps.db.one('SELECT id FROM users WHERE firebase_uid = ?', ['ownerA']);
  assert.equal((await t.deps.db.query('SELECT interest FROM user_interests WHERE user_id = ?', [a.id]))[0].interest, 'secret_a');
  assert.equal((await t.request('GET', '/me/notification-preferences', { token: tok('intruder') })).body.data.enabled, true);
  assert.notEqual((await t.request('GET', '/me', { token: tok('intruder') })).body.data.id, a.id);
  // sızıntı: başka kullanıcıya ait iç alanlar yanıtta yok
  const me = (await t.request('GET', '/me', { token: tok('intruder') })).body.data;
  assert.equal('firebase_uid' in me, false);
  assert.equal('user_id' in me, false);
});

test('bump: sayaç artar, alt sınır 0, profilde görünür', async () => {
  await t.request('GET', '/me', { token: tok('cnt') });
  const u = await t.deps.db.one('SELECT id FROM users WHERE firebase_uid = ?', ['cnt']);
  await t.deps.profile.bump(u.id, 'chat_count', 3);
  await t.deps.profile.bump(u.id, 'image_count', 1);
  await t.deps.db.tx((c) => t.deps.profile.bump(u.id, 'assistant_count', -5, c));
  const me = (await t.request('GET', '/me', { token: tok('cnt') })).body.data;
  assert.equal(me.chat_count, 3);
  assert.equal(me.image_count, 1);
  assert.equal(me.assistant_count, 0);
  await assert.rejects(() => t.deps.profile.bump(u.id, 'id; DROP TABLE users', 1));
});

test('DELETE /me: hesap hemen kalıcı silinir, data null', async () => {
  await t.request('GET', '/me', { token: tok('gone') });
  const r = await t.request('DELETE', '/me', { token: tok('gone') });
  assert.equal(r.status, 200);
  assert.equal(r.body.data, null);
  assert.equal(await t.deps.db.one('SELECT id FROM users WHERE firebase_uid = ?', ['gone']), null);
});

test('performans: GET /me kalabalık tabloda', async () => {
  await t.request('GET', '/me', { token: tok('perf') });
  const { id } = await t.deps.db.one('SELECT id FROM users WHERE firebase_uid = ?', ['perf']);
  await t.seedRows('users', 2000, (i) => ({ id: randomUUID(), firebase_uid: `bulk${i}`, auth_provider: 'google' }));
  const p = await t.perf('GET', '/me', { token: tok('perf') });
  assert.ok(id);
  assert.ok(p.p95 <= 120, `p95 ${p.p95}`);
  assert.ok(p.maxQueries <= 8, `${p.maxQueries} sorgu`);
  assert.ok(p.bytes <= 60_000);
});
