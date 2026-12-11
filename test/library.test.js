'use strict';

// Üretildi: tools/backend_stub.py — kimlik testleri hazır; sözleşme / iş kuralı / sahiplik / performans testlerini yaz
// (todo olanları gerçek teste çevir — altın örnek templates/node_backend_example/test/notes.test.js).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { test, before, after } = require('node:test');
const { setup } = require('./helpers');

/** @type {Awaited<ReturnType<typeof setup>>} */
let t;
before(async () => {
  t = await setup();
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

/** Kullanıcı kimliği (ilk istekle oluşur) @param {string} uid */
async function userId(uid) {
  await t.request('GET', '/library', { token: `test:${uid}` });
  return (await t.deps.db.one('SELECT id FROM users WHERE firebase_uid = ?', [uid])).id;
}

/** @param {string} uid @param {Record<string, any>} [o] */
async function addProject(uid, o = {}) {
  const id = randomUUID();
  await t.deps.db.run('INSERT INTO projects (id, user_id, name, item_count) VALUES (?, ?, ?, ?)', [id, uid, o.name ?? 'Kapadokya gezisi', o.count ?? 0]);
  return id;
}
/** @param {string} uid @param {Record<string, any>} [o] */
async function addChat(uid, o = {}) {
  const id = randomUUID();
  await t.deps.db.run(
    'INSERT INTO chats (id, user_id, title, model_id, project_id, last_message_preview, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [id, uid, o.title ?? 'Haftalık yemek planı', 'm1', o.project ?? null, o.preview ?? null, o.at ?? new Date()]);
  return id;
}
/** @param {string} uid @param {Record<string, any>} [o] */
async function addMedia(uid, o = {}) {
  const id = randomUUID();
  await t.deps.db.run(
    `INSERT INTO generated_media (id, user_id, kind, tool, prompt, token_cost, path_full, path_thumb, project_id, created_at)
     VALUES (?, ?, 'image', 'image_generator', ?, 4, 'a/f.webp', 'a/t.webp', ?, ?)`,
    [id, uid, o.prompt ?? 'Göl kenarında kulübe', o.project ?? null, o.at ?? new Date()]);
  return id;
}

test('GET /library kimlik ister', async () => {
  assert.equal((await t.request('GET', '/library')).status, 401);
});

test('GET /library sözleşmeye uyar (mock alanları) ve geçmişi birleştirir', async () => {
  const uid = await userId('lib-a');
  await addProject(uid);
  const c = await addChat(uid, { at: new Date(Date.now() - 5000) });
  const m = await addMedia(uid, { prompt: 'x'.repeat(100), at: new Date() });
  const r = await t.request('GET', '/library', { token: 'test:lib-a' });
  assert.equal(r.status, 200);
  assertShape(r.body.data, fixture('library.json'));
  const h = r.body.data.history;
  assert.equal(h.length, 2);
  assert.equal(h[0].ref_id, m); // updated_at DESC
  assert.equal(h[0].kind, 'image');
  assert.equal(h[0].title.length, 60);
  assert.ok(h[0].thumb_url);
  assert.equal(h[1].ref_id, c);
  assert.equal(h[1].kind, 'chat');
  assert.equal(r.body.data.recent_media.length, 1);
  assert.deepEqual(r.body.data.projects[0].chats, []);
});

test('GET /library başkasının verisini göstermez', async () => {
  const other = await userId('lib-other');
  await addProject(other);
  await addChat(other);
  await addMedia(other);
  await userId('lib-empty');
  const r = await t.request('GET', '/library', { token: 'test:lib-empty' });
  assert.deepEqual([r.body.data.projects, r.body.data.recent_media, r.body.data.history], [[], [], []]);
});

test('GET /library/search kimlik ister', async () => {
  assert.equal((await t.request('GET', '/library/search?q=ab')).status, 401);
});

test('GET /library/search doğrulama: q kısa / uzun / tür geçersiz / fazla alan → 422', async () => {
  for (const qs of ['', '?q=a', `?q=${'x'.repeat(101)}`, '?q=abc&type=foo', '?q=abc&x=1']) {
    assert.equal((await t.request('GET', `/library/search${qs}`, { token: 'test:lib-v' })).status, 422, qs);
  }
});

test('GET /library/search sözleşmeye uyar, türe göre süzer, başkasınınkini bulmaz', async () => {
  const uid = await userId('lib-s');
  const other = await userId('lib-s-other');
  await addProject(uid, { name: 'Kapadokya gezisi' });
  await addChat(uid, { title: 'Kapadokya planı', preview: 'balon turu' });
  await addMedia(uid, { prompt: 'Kapadokya balonları' });
  await addProject(other, { name: 'Kapadokya gizli' });
  await addChat(other, { title: 'Kapadokya gizli' });
  await addMedia(other, { prompt: 'Kapadokya gizli' });
  const r = await t.request('GET', '/library/search?q=Kapadokya', { token: 'test:lib-s' });
  assert.equal(r.status, 200);
  assertShape(r.body.data, fixture('library_search.json'));
  const d = r.body.data;
  assert.equal(d.query, 'Kapadokya');
  assert.equal(d.projects.length, 1);
  assert.equal(d.chats.length, 1);
  assert.equal(d.media.length, 1);
  assert.equal(d.total, 3);
  const only = (await t.request('GET', '/library/search?q=Kapadokya&type=chats', { token: 'test:lib-s' })).body.data;
  assert.deepEqual([only.projects.length, only.chats.length, only.media.length, only.total], [0, 1, 0, 1]);
  const none = (await t.request('GET', '/library/search?q=zzqqxx', { token: 'test:lib-s' })).body.data;
  assert.equal(none.total, 0);
});

test('GET /library/search operatör karakterleri sorguyu bozmaz', async () => {
  const r = await t.request('GET', '/library/search?q=%2B-%22%40%40%20ab', { token: 'test:lib-op' });
  assert.equal(r.status, 200);
});

test('GET /projects/:id kimlik ister', async () => {
  assert.equal((await t.request('GET', '/projects/x1')).status, 401);
});

test('GET /projects/:id sözleşmeye uyar: sohbet + medya + dosya', async () => {
  const uid = await userId('lib-p');
  const p = await addProject(uid, { count: 3 });
  await addChat(uid, { project: p, preview: 'son mesaj' });
  await addMedia(uid, { project: p });
  await t.deps.db.run(
    `INSERT INTO user_files (id, user_id, kind, name, mime_type, size_bytes, path, project_id)
     VALUES (?, ?, 'pdf', 'rapor.pdf', 'application/pdf', 1234, 'files/rapor.pdf', ?)`, [randomUUID(), uid, p]);
  const r = await t.request('GET', `/projects/${p}`, { token: 'test:lib-p' });
  assert.equal(r.status, 200);
  assertShape(r.body.data, fixture('project_detail.json'));
  const d = r.body.data;
  assert.equal(d.item_count, 3);
  assert.equal(d.chats.length, 1);
  assert.equal(d.media.length, 1);
  assert.equal(d.files.length, 1);
  assert.equal(d.files[0].name, 'rapor.pdf');
  assert.equal(d.share_url, null);
});

test('sahiplik: başkasının projesi 404, yok olan proje 404', async () => {
  const owner = await userId('lib-own');
  await userId('lib-intruder');
  const p = await addProject(owner);
  assert.equal((await t.request('GET', `/projects/${p}`, { token: 'test:lib-intruder' })).status, 404);
  assert.equal((await t.request('GET', `/projects/${randomUUID()}`, { token: 'test:lib-own' })).status, 404);
});

test('performans: kütüphane / arama / proje detayı', async () => {
  const uid = await userId('lib-perf');
  const other = await userId('lib-perf-other');
  const day = (/** @type {number} */ i) => new Date(Date.now() - i * 1000);
  for (const owner of [uid, other]) {
    await t.seedRows('projects', 2000, (i) => ({ id: randomUUID(), user_id: owner, name: `Proje ${i} kapadokya`, item_count: 1, updated_at: day(i) }));
    await t.seedRows('chats', 2000, (i) => ({ id: randomUUID(), user_id: owner, title: `Sohbet ${i} kapadokya`, model_id: 'm1', updated_at: day(i) }));
    await t.seedRows('generated_media', 2000, (i) => ({
      id: randomUUID(), user_id: owner, kind: 'image', tool: 'image_generator', prompt: `Görsel ${i} kapadokya`, token_cost: 4,
      path_full: 'a/f.webp', path_thumb: 'a/t.webp', created_at: day(i),
    }));
  }
  const [p0] = await t.deps.db.query('SELECT id FROM projects WHERE user_id = ? LIMIT 1', [uid]);
  for (let i = 0; i < 60; i++) await t.deps.db.run('UPDATE chats SET project_id = ? WHERE user_id = ? AND title = ?', [p0.id, uid, `Sohbet ${i} kapadokya`]);
  for (const url of ['/library', '/library/search?q=kapadokya', `/projects/${p0.id}`]) {
    const p = await t.perf('GET', url, { token: 'test:lib-perf' });
    assert.ok(p.p95 <= 120, `${url} p95 ${p.p95}`);
    assert.ok(p.maxQueries <= 5, `${url}: ${p.maxQueries} sorgu`);
    assert.ok(p.bytes <= 60_000, `${url}: ${p.bytes} bayt`);
  }
});
