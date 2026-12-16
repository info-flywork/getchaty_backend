'use strict';

const assert = require('node:assert/strict');
const { test, before, after } = require('node:test');
const { setup } = require('./helpers');
const { tick } = require('../src/worker');

/** @type {Awaited<ReturnType<typeof setup>>} */
let t;
before(async () => {
  t = await setup();
});
after(() => t.close());

test('/auth/sync kullanıcıyı oluşturur, ikinci kez aynı kullanıcıyı döndürür', async () => {
  const a = await t.request('POST', '/auth/sync', { token: 'test:u1:ayse@example.com' });
  assert.equal(a.status, 200);
  assert.equal(a.body.data.created, true);
  assert.equal(a.body.data.user.email, 'ayse@example.com');
  assert.equal(a.body.data.user.auth_provider, 'google');
  const b = await t.request('POST', '/auth/sync', { token: 'test:u1:ayse@example.com' });
  assert.equal(b.body.data.created, false);
  assert.equal(b.body.data.user.id, a.body.data.user.id);
});

test('aynı e-postayla başka Firebase kimliği başka hesap olur (e-postayla hesap ele geçirme yok)', async () => {
  const other = await t.request('POST', '/auth/sync', { token: 'test:attacker:ayse@example.com' });
  const victim = await t.deps.users.findByFirebaseUid('u1');
  assert.notEqual(other.body.data.user.id, victim.id);
});

test('ilk istek /auth/sync olmasa da kullanıcı oluşur (GET /me)', async () => {
  const r = await t.request('GET', '/account', { token: 'test:u2' });
  assert.equal(r.status, 200);
  assert.equal(r.body.data.user.auth_provider, 'phone');
});

test('PATCH /me doğrular ve günceller', async () => {
  const bad = await t.request('PATCH', '/account', { token: 'test:u2', body: { locale: 'türkçe' } });
  assert.equal(bad.status, 422);
  const unknown = await t.request('PATCH', '/account', { token: 'test:u2', body: { role: 'admin' } });
  assert.equal(unknown.status, 422, 'bilinmeyen alan kabul edilmez');
  const ok = await t.request('PATCH', '/account', { token: 'test:u2', body: { display_name: 'Mehmet', locale: 'en' } });
  assert.equal(ok.body.data.user.display_name, 'Mehmet');
  assert.equal(ok.body.data.user.locale, 'en');
});

test('hesap silme (bekleme süresi yok): hemen kalıcı silinir (Firebase + RevenueCat + OneSignal + DB)', async () => {
  const me = await t.request('GET', '/account', { token: 'test:del1' });
  const id = me.body.data.user.id;
  await t.deps.db.run("INSERT INTO entitlements (user_id, entitlement) VALUES (?, 'premium')", [id]);
  t.deps.revenueCat.enabled = true;
  const del = await t.request('DELETE', '/account', { token: 'test:del1' });
  t.deps.revenueCat.enabled = false;
  assert.equal(del.status, 200);
  assert.deepEqual(t.calls.firebaseDeleted, ['del1']);
  assert.deepEqual(t.calls.rcDeleted, [id]);
  assert.deepEqual(t.calls.osDeleted, [id]);
  assert.equal(await t.deps.db.one('SELECT id FROM users WHERE id = ?', [id]), null);
  assert.equal((await t.deps.db.query('SELECT * FROM entitlements WHERE user_id = ?', [id])).length, 0, 'cascade');
});

test('silinen hesabın sahibi aynı hesapla hemen yeniden girince yeni, boş hesap açılır', async () => {
  const first = (await t.request('POST', '/auth/sync', { token: 'test:again1' })).body.data.user.id;
  await t.request('DELETE', '/account', { token: 'test:again1' });
  const back = await t.request('POST', '/auth/sync', { token: 'test:again1' });
  assert.equal(back.status, 200);
  assert.equal(back.body.data.created, true);
  assert.notEqual(back.body.data.user.id, first);
});

test('dış servis hatasında hesap kapalı kalır, worker sonra kalıcı siler', async () => {
  const me = await t.request('GET', '/account', { token: 'test:del2' });
  const id = me.body.data.user.id;
  const realDelete = t.deps.firebaseUsers.delete;
  t.deps.firebaseUsers.delete = async () => { throw new Error('firebase kapalı'); };
  try {
    assert.equal((await t.request('DELETE', '/account', { token: 'test:del2' })).status, 200);
  } finally {
    t.deps.firebaseUsers.delete = realDelete;
  }
  const after = await t.request('GET', '/account', { token: 'test:del2' });
  assert.equal(after.status, 401);
  assert.equal(after.body.code, 'ACCOUNT_DELETED');
  const ran = await tick(t.deps);
  assert.ok(ran.includes('account-purge'));
  assert.equal(await t.deps.db.one('SELECT id FROM users WHERE id = ?', [id]), null);
});

test('bekleme süresi varsa yeniden giriş silmeyi iptal eder', async () => {
  const t2 = await setup({ config: { ACCOUNT_DELETION_GRACE_DAYS: '30' } });
  try {
    await t2.request('GET', '/account', { token: 'test:g1' });
    await t2.request('DELETE', '/account', { token: 'test:g1' });
    assert.equal((await t2.request('GET', '/account', { token: 'test:g1' })).status, 401, 'eski token ile istek hesabı geri getirmez');
    const back = await t2.request('POST', '/auth/sync', { token: 'test:g1' });
    assert.equal(back.status, 200);
    assert.equal((await t2.request('GET', '/account', { token: 'test:g1' })).status, 200);
    await tick(t2.deps);
    assert.deepEqual(t2.calls.firebaseDeleted, []);
  } finally {
    await t2.close();
  }
});

test('misafire Google bağlanınca ad, fotoğraf ve giriş yöntemi güncellenir; dolu ad ezilmez', async () => {
  const uid = `guest_${Date.now()}`;
  await t.deps.users.syncFromToken({ uid, exp: 0, firebase: { sign_in_provider: 'anonymous' } });
  const { user } = await t.deps.users.syncFromToken({
    uid, exp: 0, email: 'linked@example.com', email_verified: true, name: 'Ayşe Yılmaz', picture: 'https://example.com/p.jpg',
    firebase: { sign_in_provider: 'google.com' },
  });
  assert.equal(user.display_name, 'Ayşe Yılmaz');
  assert.equal(user.photo_url, 'https://example.com/p.jpg');
  assert.equal(user.auth_provider, 'google');
  assert.equal(user.email, 'linked@example.com');
  const again = await t.deps.users.syncFromToken({ uid, exp: 0, name: 'Başka Ad', firebase: { sign_in_provider: 'google.com' } });
  assert.equal(again.user.display_name, 'Ayşe Yılmaz');
});
