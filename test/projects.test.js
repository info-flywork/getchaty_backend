'use strict';

// Projeler: oluştur / yeniden adlandır / sil / dosya ekle — sözleşme, doğrulama, iş kuralları, sahiplik.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { test, before, after } = require('node:test');
const { setup } = require('./helpers');

/** @type {Awaited<ReturnType<typeof setup>>} */
let t;
before(async () => {
  t = await setup({ config: { MEDIA_DRIVER: 'memory' } });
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

/** kullanıcıyı oluşturur ve satırını döner */
async function mkUser(uid) {
  await t.request('GET', '/models', { token: `test:${uid}` });
  return t.deps.db.one('SELECT * FROM users WHERE firebase_uid = ?', [uid]);
}
const mkProject = async (uid, name = 'Proje') => (await t.request('POST', '/projects', { token: `test:${uid}`, body: { name } })).body.data;
const mkFile = async (uid) => {
  const me = await mkUser(uid);
  return t.deps.files.storeGenerated(me, { name: 'not.txt', mime: 'text/plain', buffer: Buffer.from('merhaba'), source: 'export' });
};
const countOf = async (id) => (await t.deps.db.one('SELECT item_count FROM projects WHERE id = ?', [id])).item_count;

test('POST /projects kimlik ister', async () => {
  assert.equal((await t.request('POST', '/projects')).status, 401);
});

test('POST /projects: proje oluşur, Project şekli, ad kırpılır', async () => {
  const r = await t.request('POST', '/projects', { token: 'test:a', body: { name: '  Kapadokya  ' } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const d = r.body.data;
  assertShape(d, { id: 'x', name: 'x', item_count: 0, updated_at: 'x', chats: [], media: [], files: [], share_url: null });
  assert.equal(d.name, 'Kapadokya');
  assert.equal(d.item_count, 0);
  assert.deepEqual([d.chats, d.media, d.files, d.share_url], [[], [], [], null]);
});

test('POST /projects doğrulama: boş / uzun ad / fazla alan 422', async () => {
  for (const body of [{ name: '' }, { name: '   ' }, { name: 'x'.repeat(81) }, {}, { name: 'a', user_id: 'başkası' }]) {
    assert.equal((await t.request('POST', '/projects', { token: 'test:a', body })).status, 422, JSON.stringify(body).slice(0, 40));
  }
});

test('POST /projects: 200 etkin proje sınırı → 409 LIMIT_REACHED (silinen sayılmaz)', async () => {
  const me = await mkUser('limit');
  await t.seedRows('projects', 200, (i) => ({ id: randomUUID(), user_id: me.id, name: `p${i}` }));
  const r = await t.request('POST', '/projects', { token: 'test:limit', body: { name: 'fazla' } });
  assert.equal(r.status, 409);
  assert.equal(r.body.code, 'LIMIT_REACHED');
  await t.deps.db.run('UPDATE projects SET deleted_at = NOW(3) WHERE user_id = ? LIMIT 1', [me.id]);
  assert.equal((await t.request('POST', '/projects', { token: 'test:limit', body: { name: 'sığar' } })).status, 200);
});

test('PATCH /projects/:id kimlik ister', async () => {
  assert.equal((await t.request('PATCH', '/projects/x1')).status, 401);
});

test('PATCH /projects/:id: yeniden adlandırır, güncel nesneyi döner; doğrulama', async () => {
  const p = await mkProject('ren', 'Eski');
  const r = await t.request('PATCH', `/projects/${p.id}`, { token: 'test:ren', body: { name: ' Yeni ' } });
  assert.equal(r.status, 200);
  assert.equal(r.body.data.name, 'Yeni');
  assert.equal(r.body.data.id, p.id);
  assert.equal((await t.request('PATCH', `/projects/${p.id}`, { token: 'test:ren', body: { name: '' } })).status, 422);
  assert.equal((await t.request('PATCH', `/projects/${p.id}`, { token: 'test:ren', body: { name: 'x', item_count: 5 } })).status, 422);
  assert.equal((await t.request('PATCH', `/projects/${randomUUID()}`, { token: 'test:ren', body: { name: 'x' } })).status, 404);
});

test('DELETE /projects/:id kimlik ister', async () => {
  assert.equal((await t.request('DELETE', '/projects/x1')).status, 401);
});

test('DELETE /projects/:id: yumuşak silme, içindekilerin project_id NULL olur, ikinci silme 404', async () => {
  const p = await mkProject('del');
  const f = await mkFile('del');
  assert.equal((await t.request('POST', `/projects/${p.id}/files`, { token: 'test:del', body: { media_id: f.id } })).status, 200);
  const r = await t.request('DELETE', `/projects/${p.id}`, { token: 'test:del' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.data, { id: p.id, deleted: true });
  const row = await t.deps.db.one('SELECT deleted_at FROM projects WHERE id = ?', [p.id]);
  assert.ok(row.deleted_at, 'satır silinmez, deleted_at dolar');
  assert.equal((await t.deps.db.one('SELECT project_id FROM user_files WHERE id = ?', [f.id])).project_id, null);
  assert.equal((await t.request('DELETE', `/projects/${p.id}`, { token: 'test:del' })).status, 404);
  assert.equal((await t.request('PATCH', `/projects/${p.id}`, { token: 'test:del', body: { name: 'x' } })).status, 404);
});

test('POST /projects/:id/files kimlik ister', async () => {
  assert.equal((await t.request('POST', '/projects/x1/files')).status, 401);
});

test('POST /projects/:id/files sözleşmeye uyar; sayaç + 1, idempotent', async () => {
  const p = await mkProject('fl');
  const f = await mkFile('fl');
  const r = await t.request('POST', `/projects/${p.id}/files`, { token: 'test:fl', body: { media_id: f.id } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assertShape(r.body.data, fixture('project_file.json'));
  assert.equal(r.body.data.id, f.id);
  assert.equal(await countOf(p.id), 1);
  assert.equal((await t.deps.db.one('SELECT project_id FROM user_files WHERE id = ?', [f.id])).project_id, p.id);
  // tekrar: sayaç artmaz
  assert.equal((await t.request('POST', `/projects/${p.id}/files`, { token: 'test:fl', body: { media_id: f.id } })).status, 200);
  assert.equal(await countOf(p.id), 1);
});

test('POST /projects/:id/files: görsel (media kimliği) user_files satırına dönüşür', async () => {
  const me = await mkUser('img');
  const p = await mkProject('img');
  const mid = randomUUID();
  await t.deps.db.run("INSERT INTO media (id, user_id, kind, path_full, path_thumb, width, height, bytes) VALUES (?, ?, 'images', 'images/2026/01/m-1080.webp', 'images/2026/01/m-320.webp', 10, 10, 3)", [mid, me.id]);
  const r = await t.request('POST', `/projects/${p.id}/files`, { token: 'test:img', body: { media_id: mid } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.data.kind, 'image');
  assert.equal(await countOf(p.id), 1);
});

test('POST /projects/:id/files: doğrulama ve bulunamayanlar', async () => {
  const p = await mkProject('nf');
  const f = await mkFile('nf');
  assert.equal((await t.request('POST', `/projects/${p.id}/files`, { token: 'test:nf', body: {} })).status, 422);
  assert.equal((await t.request('POST', `/projects/${p.id}/files`, { token: 'test:nf', body: { media_id: f.id, x: 1 } })).status, 422);
  const missing = await t.request('POST', `/projects/${p.id}/files`, { token: 'test:nf', body: { media_id: randomUUID() } });
  assert.equal(missing.status, 404);
  assert.equal(missing.body.code, 'FILE_NOT_FOUND');
  assert.equal((await t.request('POST', `/projects/${randomUUID()}/files`, { token: 'test:nf', body: { media_id: f.id } })).status, 404);
});

test('sahiplik: başkasının projesi / dosyası → 404 (BE-21)', async () => {
  const mine = await mkProject('owner');
  const intruderFile = await mkFile('intruder');
  const ownerFile = await mkFile('owner');
  const tk = { token: 'test:intruder' };
  assert.equal((await t.request('PATCH', `/projects/${mine.id}`, { ...tk, body: { name: 'y' } })).status, 404);
  assert.equal((await t.request('DELETE', `/projects/${mine.id}`, tk)).status, 404);
  assert.equal((await t.request('POST', `/projects/${mine.id}/files`, { ...tk, body: { media_id: intruderFile.id } })).status, 404);
  // başkasının dosyasını kendi projeme bağlayamam
  const own = await mkProject('intruder');
  const r = await t.request('POST', `/projects/${own.id}/files`, { ...tk, body: { media_id: ownerFile.id } });
  assert.equal(r.status, 404);
  assert.equal(await countOf(own.id), 0);
  assert.equal((await t.deps.db.one('SELECT name, deleted_at FROM projects WHERE id = ?', [mine.id])).deleted_at, null);
});

test('servis API: owned / bump / setShareToken / byShareToken', async () => {
  const me = await mkUser('svc');
  const other = await mkUser('svc2');
  const p = await mkProject('svc');
  assert.ok(await t.deps.projects.owned(me, p.id));
  assert.equal(await t.deps.projects.owned(other, p.id), null);
  await t.deps.db.tx((conn) => t.deps.projects.bump(p.id, 3, conn));
  assert.equal(await countOf(p.id), 3);
  const tok = await t.deps.projects.setShareToken(me, p.id);
  assert.match(tok, /^[A-Za-z0-9_-]{22}$/);
  assert.equal(await t.deps.projects.setShareToken(me, p.id), tok); // aynı belirteç
  assert.equal((await t.deps.projects.byShareToken(tok)).id, p.id);
  await assert.rejects(() => t.deps.projects.setShareToken(other, p.id), (/** @type {any} */ e) => e.status === 404);
});
