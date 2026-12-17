'use strict';

// Paylaşım bağlantıları: sözleşme, sahiplik, herkese açık sayfa (HTML kaçışı, başlıklar, 404, kişisel veri yok).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { test, before, after } = require('node:test');
const { setup } = require('./helpers');

/** @type {Awaited<ReturnType<typeof setup>>} */
let t;
before(async () => {
  t = await setup({ config: { PUBLIC_BASE_URL: 'https://api.example.test' } });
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

const MODEL = 'gpt-5-4-nano';
const userId = async (uid) => (await t.deps.db.one('SELECT id FROM users WHERE firebase_uid = ?', [uid])).id;
const newChat = async (who) => (await t.request('POST', '/chats', { token: `test:${who}`, body: { model_id: MODEL } })).body.data;
const newProject = async (who, name = 'Proje') => (await t.request('POST', '/projects', { token: `test:${who}`, body: { name } })).body.data;
const html = (url, headers = {}) => fetch(`${t.base}${url}`, { headers });

test('POST /chats/:id/share ve /projects/:id/share kimlik ister', async () => {
  assert.equal((await t.request('POST', '/chats/x1/share')).status, 401);
  assert.equal((await t.request('POST', '/projects/x1/share')).status, 401);
});

test('POST /chats/:id/share sözleşmeye uyar; tekrar çağrı aynı adres', async () => {
  const chat = await newChat('a');
  const r = await t.request('POST', `/chats/${chat.id}/share`, { token: 'test:a' });
  assert.equal(r.status, 200);
  assertShape(r.body.data, fixture('chat_share.json'));
  assert.match(r.body.data.share_url, /^https:\/\/api\.example\.test\/s\/[A-Za-z0-9_-]{22}$/);
  const again = await t.request('POST', `/chats/${chat.id}/share`, { token: 'test:a' });
  assert.equal(again.body.data.share_url, r.body.data.share_url);
  assert.deepEqual(Object.keys(r.body.data), ['share_url']);
});

test('POST /projects/:id/share sözleşmeye uyar; tekrar çağrı aynı adres', async () => {
  const p = await newProject('a');
  const r = await t.request('POST', `/projects/${p.id}/share`, { token: 'test:a' });
  assert.equal(r.status, 200);
  assertShape(r.body.data, fixture('project_share.json'));
  assert.match(r.body.data.share_url, /\/s\/[A-Za-z0-9_-]{22}$/);
  assert.equal((await t.request('POST', `/projects/${p.id}/share`, { token: 'test:a' })).body.data.share_url, r.body.data.share_url);
});

test('doğrulama: gövdede izinsiz alan 422', async () => {
  const chat = await newChat('val');
  assert.equal((await t.request('POST', `/chats/${chat.id}/share`, { token: 'test:val', body: { user_id: 'x' } })).status, 422);
  assert.equal((await t.request('POST', '/projects/x1/share', { token: 'test:val', body: { share_token: 'x' } })).status, 422);
});

test('sahiplik: başkasının sohbeti / projesi paylaşılamaz (404), olmayan 404', async () => {
  const chat = await newChat('owner');
  const p = await newProject('owner');
  await t.request('GET', '/chats', { token: 'test:intruder' });
  for (const url of [`/chats/${chat.id}/share`, `/projects/${p.id}/share`, '/chats/yok/share', '/projects/yok/share']) {
    assert.equal((await t.request('POST', url, { token: 'test:intruder' })).status, 404, url);
  }
  const row = await t.deps.db.one('SELECT share_token FROM chats WHERE id = ?', [chat.id]);
  assert.equal(row.share_token, null);
});

test('GET /s/:token sohbet: HTML, kaçışlı içerik, önbellek / noindex başlıkları, kişisel veri yok', async () => {
  const chat = await newChat('pub');
  const me = await userId('pub');
  await t.deps.db.run('UPDATE chats SET title = ? WHERE id = ?', ['<b>Başlık</b> & "x"', chat.id]);
  await t.seedRows('chat_messages', 150, (i) => ({
    id: randomUUID(), chat_id: chat.id, user_id: me, role: i % 2 ? 'assistant' : 'user',
    content: i === 149 ? '<script>alert(1)</script>son' : `mesaj-${i}-`, created_at: new Date(Date.now() - (150 - i) * 1000),
  }));
  const { share_url } = (await t.request('POST', `/chats/${chat.id}/share`, { token: 'test:pub' })).body.data;
  const r = await html(new URL(share_url).pathname);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /text\/html/);
  assert.equal(r.headers.get('cache-control'), 'public, max-age=60');
  assert.match(r.headers.get('x-robots-tag'), /noindex/);
  const body = await r.text();
  assert.match(body, /name="robots" content="noindex/);
  assert.ok(body.includes('&lt;script&gt;alert(1)&lt;/script&gt;son'));
  assert.ok(!body.includes('<script>'));
  assert.ok(body.includes('&lt;b&gt;Başlık&lt;/b&gt; &amp; &quot;x&quot;'));
  assert.ok(body.includes('mesaj-149-') === false && body.includes('mesaj-50-'), 'son 100 mesaj (50..149)');
  assert.ok(!body.includes('mesaj-49-'));
  assert.ok(body.includes('apps.apple.com') && body.includes('play.google.com'));
  assert.ok(!body.includes('test:pub') && !body.includes('pub@'));
});

test('GET /s/:token proje: ad + sohbet başlıkları + küçük resimler', async () => {
  const p = await newProject('proj', 'Gizli <Proje>');
  const me = await userId('proj');
  const chat = await newChat('proj');
  await t.request('PATCH', `/chats/${chat.id}`, { token: 'test:proj', body: { title: 'Sohbet <i>1</i>' } });
  await t.deps.db.run('UPDATE chats SET project_id = ? WHERE id = ?', [p.id, chat.id]);
  const mid = randomUUID();
  await t.deps.db.run("INSERT INTO media (id, user_id, kind, path_full, path_thumb, width, height, bytes) VALUES (?, ?, 'images', 'i/m-1080.webp', 'i/m-320.webp', 10, 10, 3)", [mid, me]);
  await t.deps.db.run(
    "INSERT INTO user_files (id, user_id, kind, name, mime_type, size_bytes, path, project_id, thumb_media_id) VALUES (?, ?, 'image', 'a.png', 'image/png', 3, 'i/m-1080.webp', ?, ?)",
    [randomUUID(), me, p.id, mid]);
  const { share_url } = (await t.request('POST', `/projects/${p.id}/share`, { token: 'test:proj' })).body.data;
  const r = await html(new URL(share_url).pathname, { 'accept-language': 'tr-TR' });
  assert.equal(r.status, 200);
  const body = await r.text();
  assert.ok(body.includes('Gizli &lt;Proje&gt;'));
  assert.ok(body.includes('Sohbet &lt;i&gt;1&lt;/i&gt;'));
  assert.ok(body.includes(t.deps.storage.url('i/m-320.webp')));
  assert.ok(body.includes('lang="tr"'));
  assert.ok(!body.includes('i/m-1080.webp'), 'tam boy görsel değil, küçük resim');
});

test('GET /s/:token bulunamazsa / biçimsiz / silinmişse 404 HTML', async () => {
  for (const token of ['yok', 'A'.repeat(22), 'x'.repeat(40)]) {
    const r = await html(`/s/${token}`);
    assert.equal(r.status, 404, token);
    assert.match(r.headers.get('content-type'), /text\/html/);
    assert.match(await r.text(), /<html/);
  }
  const chat = await newChat('del');
  const { share_url } = (await t.request('POST', `/chats/${chat.id}/share`, { token: 'test:del' })).body.data;
  const p = new URL(share_url).pathname;
  assert.equal((await html(p)).status, 200);
  await t.request('DELETE', `/chats/${chat.id}`, { token: 'test:del' });
  assert.equal((await html(p)).status, 404);
});

test('performans: sayfa sorgu sayısı sabit, hızlı', async () => {
  const chat = await newChat('perf');
  const me = await userId('perf');
  await t.seedRows('chat_messages', 2000, (i) => ({
    id: randomUUID(), chat_id: chat.id, user_id: me, role: 'user', content: `m${i}`, created_at: new Date(Date.now() - i * 1000),
  }));
  const { share_url } = (await t.request('POST', `/chats/${chat.id}/share`, { token: 'test:perf' })).body.data;
  const p = await t.perf('GET', new URL(share_url).pathname);
  assert.ok(p.p95 <= 120, `p95 ${p.p95}`);
  assert.ok(p.maxQueries <= 5, `${p.maxQueries} sorgu`);
  assert.ok(p.bytes <= 60_000, `${p.bytes} bayt`);
});
