'use strict';

// Sohbetler: sözleşme (mock alanları), kimlik, sahiplik, doğrulama, iş kuralları, performans.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { test, before, after } = require('node:test');
const { setup } = require('./helpers');
const { NEW_CHAT_TITLES } = require('../src/modules/chats/service');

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

const MODEL = 'gpt-5-4-nano';
/** @param {string} who @param {object} [body] */
const create = (who, body = { model_id: MODEL }) => t.request('POST', '/chats', { token: `test:${who}`, body });
const userId = async (uid) => (await t.deps.db.one('SELECT id FROM users WHERE firebase_uid = ?', [uid])).id;
const profileCount = async (uid) => (await t.deps.db.one('SELECT chat_count FROM user_profiles WHERE user_id = ?', [await userId(uid)]))?.chat_count ?? 0;

test('kimlik gerekli (tüm uçlar)', async () => {
  for (const [m, u] of [['GET', '/chats'], ['POST', '/chats'], ['GET', '/chats/x1'], ['PATCH', '/chats/x1'],
    ['DELETE', '/chats/x1'], ['DELETE', '/chats'], ['PATCH', '/chats/x1/settings'], ['POST', '/chats/x1/save']]) {
    assert.equal((await t.request(m, u)).status, 401, `${m} ${u}`);
  }
});

test('sözleşme: oluştur / detay / liste mock alanlarını taşır', async () => {
  const c = await create('shape');
  assert.equal(c.status, 201);
  assertShape(c.body.data, fixture('chat.json'));
  assert.ok(Object.values(NEW_CHAT_TITLES).includes(c.body.data.title));
  assert.equal(c.body.data.model_name, 'GPT-5.4 nano');
  assert.equal(c.body.data.message_count, 0);
  assert.equal(c.body.data.share_url, null);
  const one = await t.request('GET', `/chats/${c.body.data.id}`, { token: 'test:shape' });
  assert.equal(one.status, 200);
  assertShape(one.body.data, fixture('chat.json'));
  const list = await t.request('GET', '/chats', { token: 'test:shape' });
  assert.equal(list.status, 200);
  assertShape(list.body.data, fixture('chats.json'));
  assert.equal(list.body.data.items.length, 1);
  assert.equal(list.body.data.next_cursor, null);
});

test('değişiklik uçları null döner; ayar / kaydet / yeniden adlandır / model değiştir kalıcı', async () => {
  const { id } = (await create('edit')).body.data;
  const tok = { token: 'test:edit' };
  const settings = { response_length: 'short', tone: 'friendly', font_size: 'large' };
  const r1 = await t.request('PATCH', `/chats/${id}/settings`, { ...tok, body: settings });
  assert.equal(r1.status, 200);
  assert.equal(r1.body.data, null);
  assert.equal((await t.request('POST', `/chats/${id}/save`, tok)).body.data, null);
  assert.equal((await t.request('POST', `/chats/${id}/save`, tok)).status, 200); // idempotent
  const r2 = await t.request('PATCH', `/chats/${id}`, { ...tok, body: { title: '  Yeni ad ', model_id: 'deepseek-v4-1-flash' } });
  assert.equal(r2.status, 200);
  assert.equal(r2.body.data, null);
  const got = (await t.request('GET', `/chats/${id}`, tok)).body.data;
  assert.deepEqual(got.settings, settings);
  assert.equal(got.is_saved, true);
  assert.equal(got.title, 'Yeni ad');
  assert.equal(got.model_id, 'deepseek-v4-1-flash');
  assert.equal(got.model_name, 'DeepSeek V4.1 Flash');
});

test('doğrulama: gövde / sorgu / ayar değerleri → 422', async () => {
  const tok = 'test:val';
  const { id } = (await create('val')).body.data;
  assert.equal((await create('val', {})).status, 422);
  assert.equal((await create('val', { model_id: MODEL, user_id: 'x' })).status, 422);
  assert.equal((await create('val', { model_id: MODEL, kind: 'web' })).status, 422);
  assert.equal((await create('val', { model_id: MODEL, kind: 'assistant' })).status, 422); // assistant_id zorunlu
  assert.equal((await t.request('PATCH', `/chats/${id}`, { token: tok, body: {} })).status, 422);
  assert.equal((await t.request('PATCH', `/chats/${id}`, { token: tok, body: { title: '' } })).status, 422);
  assert.equal((await t.request('PATCH', `/chats/${id}`, { token: tok, body: { title: 'x'.repeat(121) } })).status, 422);
  assert.equal((await t.request('PATCH', `/chats/${id}/settings`, { token: tok, body: { response_length: 'huge', tone: 'standard', font_size: 'small' } })).status, 422);
  assert.equal((await t.request('PATCH', `/chats/${id}/settings`, { token: tok, body: { response_length: 'short' } })).status, 422);
  assert.equal((await t.request('GET', '/chats?limit=51', { token: tok })).status, 422);
});

test('model kuralları: pasif / bilinmeyen → 422, Pro modeli ücretsiz kullanıcıya 403', async () => {
  const bad = await create('mdl', { model_id: 'yok-model' });
  assert.equal(bad.status, 422);
  assert.equal(bad.body.code, 'MODEL_UNAVAILABLE');
  const pro = await create('mdl', { model_id: 'gpt-6-astra' });
  assert.equal(pro.status, 403);
  assert.equal(pro.body.code, 'PREMIUM_REQUIRED');
  const { id } = (await create('mdl')).body.data;
  const sw = await t.request('PATCH', `/chats/${id}`, { token: 'test:mdl', body: { model_id: 'gpt-6-astra' } });
  assert.equal(sw.status, 403);
  await t.deps.db.run("INSERT INTO entitlements (user_id, entitlement) VALUES (?, 'premium')", [await userId('mdl')]);
  assert.equal((await create('mdl', { model_id: 'gpt-6-astra' })).status, 201);
});

test('asistan: katalog adı dilinde, bilinmeyen → 404, başkasının asistanı → 404', async () => {
  const ok = await create('ast', { model_id: MODEL, assistant_id: 'as_1' });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.data.kind, 'assistant');
  assert.equal(ok.body.data.assistant_id, 'as_1');
  assert.ok(ok.body.data.assistant_name);
  assert.equal((await create('ast', { model_id: MODEL, assistant_id: 'yok' })).status, 404);
  const id = randomUUID();
  await userId('ast');
  await t.deps.db.run(
    "INSERT INTO assistants (id, user_id, name, description, category, starters) VALUES (?, ?, 'Gizli', 'x', 'other', '[]')",
    [id, await userId('ast')]);
  assert.equal((await create('ast', { model_id: MODEL, assistant_id: id })).status, 201);
  assert.equal((await create('ast-other', { model_id: MODEL, assistant_id: id })).status, 404);
});

test('proje: sohbet eklenince / silinince item_count değişir, başkasının projesi 404', async () => {
  const p = (await t.request('POST', '/projects', { token: 'test:prj', body: { name: 'Proje' } })).body.data;
  const c = await create('prj', { model_id: MODEL, project_id: p.id });
  assert.equal(c.status, 201);
  assert.equal(c.body.data.project_id, p.id);
  const count = async () => (await t.deps.db.one('SELECT item_count FROM projects WHERE id = ?', [p.id])).item_count;
  assert.equal(await count(), 1);
  assert.equal((await create('prj-other', { model_id: MODEL, project_id: p.id })).status, 404);
  assert.equal((await t.request('DELETE', `/chats/${c.body.data.id}`, { token: 'test:prj' })).status, 200);
  assert.equal(await count(), 0);
});

test('sahiplik: başkasının sohbeti görünmez / değişmez / silinemez (404)', async () => {
  const mine = (await create('owner')).body.data;
  /** @type {[string, string, any?][]} */
  const cases = [
    ['GET', `/chats/${mine.id}`], ['DELETE', `/chats/${mine.id}`], ['PATCH', `/chats/${mine.id}`, { title: 'y' }],
    ['PATCH', `/chats/${mine.id}/settings`, { response_length: 'short', tone: 'standard', font_size: 'small' }],
    ['POST', `/chats/${mine.id}/save`],
  ];
  for (const [m, url, body] of cases) {
    assert.equal((await t.request(m, url, { token: 'test:intruder', body })).status, 404, `${m} ${url}`);
  }
  assert.equal((await t.request('GET', `/chats/${mine.id}`, { token: 'test:owner' })).status, 200);
  const list = await t.request('GET', '/chats', { token: 'test:intruder' });
  assert.equal(list.body.data.items.length, 0);
});

test('silme: yumuşak, sayaç düşer, paylaşım kapanır, ikinci silme 404', async () => {
  const { id } = (await create('del')).body.data;
  await create('del');
  assert.equal(await profileCount('del'), 2);
  const token = await t.deps.chats.setShareToken({ id: await userId('del') }, id);
  assert.equal(token.length, 22);
  const shared = (await t.request('GET', `/chats/${id}`, { token: 'test:del' })).body.data;
  assert.match(shared.share_url, new RegExp(`/s/${token}$`));
  assert.equal((await t.request('DELETE', `/chats/${id}`, { token: 'test:del' })).status, 200);
  assert.equal((await t.request('DELETE', `/chats/${id}`, { token: 'test:del' })).status, 404);
  assert.equal((await t.request('GET', `/chats/${id}`, { token: 'test:del' })).status, 404);
  const row = await t.deps.db.one('SELECT deleted_at, share_token FROM chats WHERE id = ?', [id]);
  assert.ok(row.deleted_at);
  assert.equal(row.share_token, null);
  assert.equal(await t.deps.chats.byShareToken(token), null);
  assert.equal(await profileCount('del'), 1);
});

test('hepsini sil: yalnızca kendi sohbetleri, proje sayacı ve chat_count sıfırlanır', async () => {
  const p = (await t.request('POST', '/projects', { token: 'test:all', body: { name: 'P' } })).body.data;
  await create('all', { model_id: MODEL, project_id: p.id });
  await create('all', { model_id: MODEL, project_id: p.id });
  await create('all');
  await create('all-other');
  assert.equal((await t.request('DELETE', '/chats', { token: 'test:all' })).body.data, null);
  assert.equal((await t.request('GET', '/chats', { token: 'test:all' })).body.data.items.length, 0);
  assert.equal((await t.deps.db.one('SELECT item_count FROM projects WHERE id = ?', [p.id])).item_count, 0);
  assert.equal(await profileCount('all'), 0);
  assert.equal((await t.request('GET', '/chats', { token: 'test:all-other' })).body.data.items.length, 1);
});

test('sayfalama: imleçle bütün sohbetler bir kez gelir, en son güncellenen önce', async () => {
  for (let i = 0; i < 5; i += 1) await create('pager');
  const uid = await userId('pager');
  const rows = await t.deps.db.query('SELECT id FROM chats WHERE user_id = ?', [uid]);
  // aynı updated_at'e sahip satırlar da imleçle kaybolmamalı
  await t.deps.db.run('UPDATE chats SET updated_at = ? WHERE id IN (?)', [new Date('2026-01-01T00:00:00Z'), rows.slice(0, 3).map((r) => r.id)]);
  const seen = [];
  let cursor = null;
  do {
    const r = await t.request('GET', `/chats?limit=2${cursor ? `&cursor=${cursor}` : ''}`, { token: 'test:pager' });
    seen.push(...r.body.data.items.map((c) => c.id));
    cursor = r.body.data.next_cursor;
  } while (cursor);
  assert.equal(seen.length, 5);
  assert.equal(new Set(seen).size, 5);
});

test('servis API: touch / createForTool / listByProject / search / recent', async () => {
  const { id } = (await create('svc')).body.data;
  const user = await t.deps.users.findByFirebaseUid('svc');
  await t.deps.chats.touch(id, 'x'.repeat(300), 2);
  const got = (await t.request('GET', `/chats/${id}`, { token: 'test:svc' })).body.data;
  assert.equal(got.message_count, 2);
  assert.equal(got.last_message_preview.length, 200);
  const tool = await t.deps.db.tx((conn) => t.deps.chats.createForTool(user, { kind: 'web', title: 'Makale özeti', modelId: MODEL, sourceUrl: 'https://example.com/a' }, conn));
  assert.equal(tool.kind, 'web');
  assert.equal(tool.source_url, 'https://example.com/a');
  assert.equal((await t.deps.chats.recent(user, 10)).length, 2);
  assert.equal((await t.deps.chats.owned(user, tool.id)).id, tool.id);
  assert.equal(await t.deps.chats.owned({ id: 'baska' }, tool.id), null);
  assert.deepEqual(await t.deps.chats.listByProject(user, randomUUID(), 5), []);
  assert.ok((await t.deps.chats.search(user, 'Makale', 5)).some((c) => c.id === tool.id));
  assert.deepEqual(await t.deps.chats.search(user, '   ', 5), []);
});

// BE-24 performans: liste ucu gerçekçi hacimde hızlı, sorgu sayısı sabit (N+1 yok), cevap küçük.
test('performans: 2000 sohbetle liste p95 ≤ 120 ms, ≤ 5 sorgu, sayfa ≤ 60 KB', async () => {
  await t.request('GET', '/chats', { token: 'test:perf' }); // kullanıcı oluşur
  const base = Date.now();
  const row = (uid, tag) => (i) => ({ id: randomUUID(), user_id: uid, title: `${tag} ${i}`, kind: 'standard', model_id: MODEL,
    last_message_preview: 'x'.repeat(100), message_count: 3, created_at: new Date(base - i * 60_000), updated_at: new Date(base - i * 60_000) });
  await t.seedRows('chats', 2000, row(await userId('perf'), 'Sohbet'));
  // diğer kullanıcının satırları da (indeks user_id ile süzmeli)
  await t.request('GET', '/chats', { token: 'test:perf-other' });
  await t.seedRows('chats', 2000, row(await userId('perf-other'), 'B'));

  const p = await t.perf('GET', '/chats?limit=20', { token: 'test:perf' });
  assert.ok(p.p95 <= 120, `p95 ${p.p95} ms`);
  assert.ok(p.maxQueries <= 5, `istek başına ${p.maxQueries} sorgu (N+1?)`);
  assert.ok(p.bytes <= 60_000, `cevap ${p.bytes} bayt`);
  const deep = await t.request('GET', '/chats?limit=50', { token: 'test:perf' });
  assert.equal(deep.body.data.items.length, 50);
});
