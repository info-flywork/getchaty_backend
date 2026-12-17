'use strict';

// Sözleşme (mock alanları), kimlik, Pro kilidi, doğrulama, iş kuralları, sahiplik, performans (BE-20/21/24).
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { test, before, after } = require('node:test');
const sharp = /** @type {any} */ (require('sharp'));
const { setup } = require('./helpers');
const { COVER_TOKEN_COST } = require('../src/modules/assistants/service');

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

const tok = (uid) => `test:${uid}`;
let seq = 0;
const uid = (p) => `${p}${(seq += 1)}`;

/** Kullanıcıyı oluşturur; pro ise premium hakkı verir. @returns {Promise<{ token: string, id: string, uid: string }>} */
async function user(prefix, { pro = true } = {}) {
  const u = uid(prefix);
  await t.request('GET', '/assistants', { token: tok(u) });
  const row = await t.deps.db.one('SELECT id FROM users WHERE firebase_uid = ?', [u]);
  if (pro) await t.deps.db.run("INSERT INTO entitlements (user_id, entitlement) VALUES (?, 'premium')", [row.id]);
  return { token: tok(u), id: row.id, uid: u };
}

/** Kullanıcının belge dosyası (user_files satırı) */
async function addFile(userId, name, text) {
  const id = randomUUID();
  await t.deps.db.run(
    `INSERT INTO user_files (id, user_id, kind, name, mime_type, size_bytes, path, extracted_text, text_done)
     VALUES (?, ?, 'text', ?, 'text/plain', ?, ?, ?, 1)`,
    [id, userId, name, text.length, `files/2026/10/${id}.txt`, text],
  );
  return id;
}

const body = (extra = {}) => ({ name: 'Ders Koçum', description: 'Matematik anlatımı', category: 'education', starters: [], knowledge_files: [], ...extra });

const OK_CHAT = { choices: [{ message: { content: ' Merhaba, ben bir deneme cevabıyım ' } }] };
/** OpenRouter'ı sahtele; gelen istekleri kaydeder */
function fakeAi(steps) {
  const calls = [];
  t.deps.aiFetch = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    const s = steps[Math.min(calls.length - 1, steps.length - 1)];
    return { ok: (s.status ?? 200) < 400, status: s.status ?? 200, json: async () => s.json };
  };
  process.env.OPENROUTER_API_KEY = 'sk-test';
  return calls;
}
async function pngReply() {
  const png = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#2255ff' } }).png().toBuffer();
  return { json: { choices: [{ message: { content: '', images: [{ image_url: { url: `data:image/png;base64,${png.toString('base64')}` } }] } }] } };
}
const balanceOf = (userId) => t.deps.wallet.balance({ id: userId });

// ── kimlik ──────────────────────────────────────────────────────────────────────

test('GET /assistants kimlik ister', async () => {
  assert.equal((await t.request('GET', '/assistants')).status, 401);
});

test('GET /assistants/covers kimlik ister', async () => {
  assert.equal((await t.request('GET', '/assistants/covers')).status, 401);
});

test('POST /assistants/covers/generate kimlik ister', async () => {
  assert.equal((await t.request('POST', '/assistants/covers/generate')).status, 401);
});

test('POST /assistants/test kimlik ister', async () => {
  assert.equal((await t.request('POST', '/assistants/test')).status, 401);
});

test('POST /assistants kimlik ister', async () => {
  assert.equal((await t.request('POST', '/assistants')).status, 401);
});

test('Pro olmayan: üç POST ucu 403 PREMIUM_REQUIRED', async () => {
  const free = await user('free', { pro: false });
  /** @type {[string, any][]} */
  const posts = [['/assistants', body()], ['/assistants/test', { draft: {}, question: 'x' }], ['/assistants/covers/generate', { name: 'x' }]];
  for (const [url, b] of posts) {
    const r = await t.request('POST', url, { token: free.token, body: b });
    assert.equal(r.status, 403, url);
    assert.equal(r.body.code, 'PREMIUM_REQUIRED');
  }
});

// ── GET /assistants ─────────────────────────────────────────────────────────────

test('GET /assistants sözleşmeye uyar; katalog 4 satır, kendi asistanım önce, dil değişir', async () => {
  const u = await user('list');
  await t.request('POST', '/assistants', { token: u.token, body: body({ name: 'Eski' }) });
  await new Promise((ok) => setTimeout(ok, 15));
  await t.request('POST', '/assistants', { token: u.token, body: body({ name: 'Yeni', instructions: 'Kısa yaz', starters: ['Merhaba'] }) });
  const r = await t.request('GET', '/assistants', { token: u.token });
  assert.equal(r.status, 200);
  assertShape(r.body.data, fixture('assistants.json'));
  const items = r.body.data.items;
  assert.deepEqual(items.map((a) => a.name), ['Yeni', 'Eski', 'Dünya Kupası Uzmanı', 'Yapay Zeka', 'Gezi Planlayıcı', 'Mutfak Şefi']);
  assert.deepEqual(items.map((a) => a.is_mine), [true, true, false, false, false, false]);
  assert.equal(items[0].instructions, 'Kısa yaz');
  assert.deepEqual(items[0].starters, ['Merhaba']);
  assert.equal(items[2].instructions, null);
  assert.equal(r.body.data.next_cursor, null);

  await t.deps.db.run("UPDATE users SET locale = 'de' WHERE id = ?", [u.id]);
  const de = await t.request('GET', '/assistants', { token: u.token });
  assert.equal(de.body.data.items[2].name, 'WM-Experte');
  await t.deps.db.run("UPDATE users SET locale = 'xx' WHERE id = ?", [u.id]);
  assert.equal((await t.request('GET', '/assistants', { token: u.token })).body.data.items[2].name, 'World Cup Expert');
});

test('GET /assistants/covers sözleşmeye uyar; hazır kapaklar herkese aynı', async () => {
  const token = (await user('cov', { pro: false })).token;
  const r = await t.request('GET', '/assistants/covers', { token });
  assert.equal(r.status, 200);
  assertShape(r.body.data, fixture('assistant_covers.json'));
  assert.equal(r.body.data.items.length, 2);
  assert.ok(r.body.data.items[0].startsWith(t.deps.storage.url('seed/')));
  assert.match(r.headers.get('cache-control'), /public/);
  // önbellek boşken bir, doluyken bir istek; ikincisi önbellekten: kimlik sorguları dışında hazır kapak sorgusu yok
  t.deps.cache.invalidate('assistants:covers');
  const cold = await t.request('GET', '/assistants/covers', { token });
  const warm = await t.request('GET', '/assistants/covers', { token });
  assert.equal(warm.queries, cold.queries - 1);
});

// ── POST /assistants ────────────────────────────────────────────────────────────

test('POST /assistants sözleşmeye uyar: 201, sayaç artar, bilgi dosyası ve model adı döner', async () => {
  const u = await user('create');
  const fileId = await addFile(u.id, 'notlar.txt', 'ders notları');
  const r = await t.request('POST', '/assistants', {
    token: u.token,
    body: body({ id: 'as_new', is_mine: false, model_name: 'x', cover_thumb_url: null, instructions: ' Sade anlat ', model_id: 'gpt-5-6',
      starters: ['Başla'], knowledge_files: [{ id: fileId, media_id: fileId, name: 'yok sayılır' }] }),
  });
  assert.equal(r.status, 201);
  assertShape(r.body.data, fixture('assistant_created.json'));
  const a = r.body.data;
  assert.notEqual(a.id, 'as_new');
  assert.equal(a.is_mine, true);
  assert.equal(a.instructions, 'Sade anlat');
  assert.equal(a.model_name, 'GPT-5.6');
  assert.equal(a.knowledge_files.length, 1);
  assert.equal(a.knowledge_files[0].id, fileId);
  assert.equal(a.knowledge_files[0].name, 'notlar.txt');
  const prof = await t.deps.db.one('SELECT assistant_count FROM user_profiles WHERE user_id = ?', [u.id]);
  assert.equal(prof.assistant_count, 1);
  const list = await t.request('GET', '/assistants', { token: u.token });
  assert.equal(list.body.data.items[0].knowledge_files[0].id, fileId);
});

test('POST /assistants doğrulama: bilinmeyen alan, boş ad, 5 öneri, kötü kategori, 6 dosya → 422', async () => {
  const u = await user('val');
  for (const b of [body({ user_id: 'başkası' }), body({ name: '' }), body({ name: 'x'.repeat(61) }), body({ starters: ['a', 'b', 'c', 'd', 'e'] }),
    body({ category: 'oyun' }), body({ instructions: 'x'.repeat(4001) }), body({ knowledge_files: Array.from({ length: 6 }, (_, i) => ({ media_id: `f${i}` })) })]) {
    assert.equal((await t.request('POST', '/assistants', { token: u.token, body: b })).status, 422);
  }
});

test('POST /assistants: kapak yalnızca uygulamanın CDN klasöründen; hazır kapakta küçük resim bulunur', async () => {
  const u = await user('cover');
  const bad = await t.request('POST', '/assistants', { token: u.token, body: body({ cover_url: 'https://evil.example.com/a.jpg' }) });
  assert.equal(bad.status, 422);
  assert.equal(bad.body.code, 'INVALID_COVER');
  const trav = await t.request('POST', '/assistants', { token: u.token, body: body({ cover_url: `${t.deps.storage.url('')}../x.webp` }) });
  assert.equal(trav.body.code, 'INVALID_COVER');
  const preset = (await t.request('GET', '/assistants/covers', { token: u.token })).body.data.items[0];
  const ok = await t.request('POST', '/assistants', { token: u.token, body: body({ cover_url: preset }) });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.data.cover_url, preset);
  assert.equal(ok.body.data.cover_thumb_url, preset.replace('-1080.webp', '-320.webp'));
});

test('POST /assistants: bilinmeyen / pasif model → 422 MODEL_UNAVAILABLE; başkasının dosyası → 404 FILE_NOT_FOUND', async () => {
  const a = await user('own');
  const b = await user('other');
  const m = await t.request('POST', '/assistants', { token: a.token, body: body({ model_id: 'yok-model' }) });
  assert.equal(m.status, 422);
  assert.equal(m.body.code, 'MODEL_UNAVAILABLE');
  const foreign = await addFile(b.id, 'gizli.txt', 'gizli');
  const f = await t.request('POST', '/assistants', { token: a.token, body: body({ knowledge_files: [{ media_id: foreign }] }) });
  assert.equal(f.status, 404);
  assert.equal(f.body.code, 'FILE_NOT_FOUND');
  assert.equal((await t.deps.db.one('SELECT COUNT(*) AS n FROM assistants WHERE user_id = ?', [a.id])).n, 0);
});

test('POST /assistants: kullanıcı başına 50 → 409 LIMIT_REACHED; silinmiş sayılmaz', async () => {
  const u = await user('limit');
  await t.seedRows('assistants', 50, (i) => ({ id: randomUUID(), user_id: u.id, name: `A${i}`, description: '', category: 'other', starters: '[]' }));
  const r = await t.request('POST', '/assistants', { token: u.token, body: body() });
  assert.equal(r.status, 409);
  assert.equal(r.body.code, 'LIMIT_REACHED');
  await t.deps.db.run('UPDATE assistants SET deleted_at = UTC_TIMESTAMP(3) WHERE user_id = ? LIMIT 1', [u.id]);
  assert.equal((await t.request('POST', '/assistants', { token: u.token, body: body() })).status, 201);
});

// ── sahiplik (BE-21) ────────────────────────────────────────────────────────────

test('sahiplik: A\'nın asistanı B\'nin listesinde görünmez; A\'nın dosyası B\'nin asistanına bağlanamaz', async () => {
  const a = await user('ownerA');
  const b = await user('intruderB');
  const mine = (await t.request('POST', '/assistants', { token: a.token, body: body({ name: 'Gizli Asistan', instructions: 'gizli talimat' }) })).body.data;
  const bList = (await t.request('GET', '/assistants', { token: b.token })).body.data.items;
  assert.ok(!bList.some((x) => x.id === mine.id || x.name === 'Gizli Asistan'));
  assert.ok(bList.every((x) => !x.is_mine));
  const fileA = await addFile(a.id, 'a.txt', 'a');
  const r = await t.request('POST', '/assistants', { token: b.token, body: body({ knowledge_files: [{ media_id: fileA }] }) });
  assert.equal(r.status, 404);
  const t2 = await t.request('POST', '/assistants/test', { token: b.token, body: { draft: { knowledge_files: [{ media_id: fileA }] }, question: 'x' } });
  assert.equal(t2.status, 404);
});

test('hesap silinince asistanlar da silinir (cascade)', async () => {
  const u = await user('gone');
  await t.request('POST', '/assistants', { token: u.token, body: body() });
  await t.request('DELETE', '/account', { token: u.token });
  await t.deps.account.purgeDue();
  assert.equal((await t.deps.db.query('SELECT id FROM assistants WHERE user_id = ?', [u.id])).length, 0);
});

// ── POST /assistants/test ───────────────────────────────────────────────────────

test('POST /assistants/test: anahtar yoksa 503 AI_NOT_CONFIGURED', async () => {
  const u = await user('tnokey');
  delete process.env.OPENROUTER_API_KEY;
  const r = await t.request('POST', '/assistants/test', { token: u.token, body: { draft: { name: 'x' }, question: 'Selam' } });
  assert.equal(r.status, 503);
  assert.equal(r.body.code, 'AI_NOT_CONFIGURED');
});

test('POST /assistants/test sözleşmeye uyar; istem = talimat + dosya metni; hiçbir şey kaydedilmez', async () => {
  const u = await user('test');
  const fileId = await addFile(u.id, 'kitap.txt', 'Önemli bilgi: cevap 42');
  const calls = fakeAi([{ json: OK_CHAT }]);
  const r = await t.request('POST', '/assistants/test', {
    token: u.token,
    body: { draft: { name: 'Taslak', description: 'd', instructions: 'Kısa cevap ver', model_id: null, is_mine: true, cover_url: 'x', knowledge_files: [{ media_id: fileId }] }, question: 'Cevap nedir?' },
  });
  assert.equal(r.status, 200);
  assertShape(r.body.data, fixture('chat_reply.json'));
  assert.equal(r.body.data.content, 'Merhaba, ben bir deneme cevabıyım');
  assert.equal(r.body.data.model_id, 'gpt-5-4-nano');
  assert.equal(r.body.data.chat_id, '');
  assert.equal(r.body.data.status, 'done');
  const sys = calls[0].body.messages[0];
  assert.equal(sys.role, 'system');
  assert.match(sys.content, /Kısa cevap ver/);
  assert.match(sys.content, /kitap\.txt/);
  assert.match(sys.content, /cevap 42/);
  assert.equal(calls[0].body.messages[1].content, 'Cevap nedir?');
  assert.equal((await t.deps.db.one('SELECT COUNT(*) AS n FROM assistants WHERE user_id = ?', [u.id])).n, 0);
  delete t.deps.aiFetch;
});

test('POST /assistants/test: dosya metni toplam 30 000 karakterle sınırlanır; model seçilebilir; yanlış model 422', async () => {
  const u = await user('tmodel');
  const f1 = await addFile(u.id, 'a.txt', 'A'.repeat(25_000));
  const f2 = await addFile(u.id, 'b.txt', 'B'.repeat(25_000));
  const calls = fakeAi([{ json: OK_CHAT }]);
  const r = await t.request('POST', '/assistants/test', {
    token: u.token, body: { draft: { model_id: 'claude-sonnet-5-5', knowledge_files: [{ media_id: f1 }, { media_id: f2 }] }, question: 'x' },
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.data.model_id, 'claude-sonnet-5-5');
  assert.equal(calls[0].body.model, 'anthropic/claude-sonnet-4.5');
  const content = calls[0].body.messages[0].content;
  assert.ok(content.length <= 30_100, `istem ${content.length} karakter`);
  assert.equal(content.includes('B'.repeat(5_000)), true);
  assert.equal(content.includes('B'.repeat(5_001)), false);
  const bad = await t.request('POST', '/assistants/test', { token: u.token, body: { draft: { model_id: 'yok' }, question: 'x' } });
  assert.equal(bad.status, 422);
  assert.equal(bad.body.code, 'MODEL_UNAVAILABLE');
  delete t.deps.aiFetch;
});

test('POST /assistants/test doğrulama: boş soru, 2001 karakter, bilinmeyen alan → 422', async () => {
  const u = await user('tval');
  for (const b of [{ draft: {}, question: '' }, { draft: {}, question: 'x'.repeat(2001) }, { draft: {}, question: 'x', extra: 1 }, { question: 'x' }]) {
    assert.equal((await t.request('POST', '/assistants/test', { token: u.token, body: b })).status, 422);
  }
});

test('POST /assistants/test: üst servis hatası 502', async () => {
  const u = await user('t502');
  t.deps.aiRetryMs = 1;
  fakeAi([{ status: 500, json: {} }]);
  const r = await t.request('POST', '/assistants/test', { token: u.token, body: { draft: {}, question: 'x' } });
  assert.equal(r.status, 502);
  assert.equal(r.body.code, 'AI_UPSTREAM_ERROR');
  delete t.deps.aiFetch;
});

// ── POST /assistants/covers/generate ────────────────────────────────────────────

test('POST /assistants/covers/generate sözleşmeye uyar: WebP 1080 + 320, CDN + media satırı, 2 token', async () => {
  const u = await user('gen');
  const before = await balanceOf(u.id);
  const calls = fakeAi([await pngReply()]);
  const r = await t.request('POST', '/assistants/covers/generate', { token: u.token, body: { name: 'Mutfak Dostu', description: 'Tarif önerir' } });
  assert.equal(r.status, 200);
  assertShape(r.body.data, fixture('assistant_cover_generated.json'));
  const { url, thumb_url, media_id } = r.body.data;
  assert.equal(await balanceOf(u.id), before - COVER_TOKEN_COST);
  assert.match(calls[0].body.messages[0].content, /Mutfak Dostu/);
  assert.equal(calls[0].body.image_config.aspect_ratio, '1:1');
  const row = await t.deps.db.one('SELECT * FROM media WHERE id = ? AND user_id = ?', [media_id, u.id]);
  assert.equal(row.kind, 'covers');
  assert.equal(t.deps.storage.url(row.path_full), url);
  assert.equal(t.deps.storage.url(row.path_thumb), thumb_url);
  const meta = await sharp(t.deps.storage.files.get(`${t.deps.storage.prefix}/${row.path_full}`)).metadata();
  assert.deepEqual([meta.format, meta.width, meta.height], ['webp', 1080, 1080]);
  // üretilen kapak asistanda kullanılabilir; küçük resim medya satırından gelir
  const a = await t.request('POST', '/assistants', { token: u.token, body: body({ cover_url: url }) });
  assert.equal(a.status, 201);
  assert.equal(a.body.data.cover_thumb_url, thumb_url);
  delete t.deps.aiFetch;
});

test('POST /assistants/covers/generate: üst servis hatasında token iade edilir; anahtar yoksa 503', async () => {
  const u = await user('genfail');
  const before = await balanceOf(u.id);
  t.deps.aiRetryMs = 1;
  fakeAi([{ status: 500, json: {} }]);
  const r = await t.request('POST', '/assistants/covers/generate', { token: u.token, body: { name: 'X' } });
  assert.equal(r.status, 502);
  assert.equal(r.body.code, 'AI_UPSTREAM_ERROR');
  assert.equal(await balanceOf(u.id), before);
  fakeAi([{ json: { choices: [{ message: { content: 'görsel yok' } }] } }]);
  assert.equal((await t.request('POST', '/assistants/covers/generate', { token: u.token, body: { name: 'X' } })).status, 502);
  assert.equal(await balanceOf(u.id), before);
  delete process.env.OPENROUTER_API_KEY;
  delete t.deps.aiFetch;
  const nokey = await t.request('POST', '/assistants/covers/generate', { token: u.token, body: { name: 'X' } });
  assert.equal(nokey.status, 503);
  assert.equal(nokey.body.code, 'AI_NOT_CONFIGURED');
  assert.equal(await balanceOf(u.id), before);
});

test('POST /assistants/covers/generate: bakiye yetmezse 402 INSUFFICIENT_TOKENS, üretim çağrılmaz', async () => {
  const u = await user('gen402');
  await balanceOf(u.id);
  const today = new Date().toISOString().slice(0, 10);
  await t.deps.db.run(
    `UPDATE token_wallets SET free_balance = 0, plan_balance = 0, purchased_balance = 0, free_refilled_on = ?, plan_period_key = ? WHERE user_id = ?`,
    [today, `lifetime|${today.slice(0, 7)}`, u.id],
  );
  const calls = fakeAi([await pngReply()]);
  const r = await t.request('POST', '/assistants/covers/generate', { token: u.token, body: { name: 'X' } });
  assert.equal(r.status, 402);
  assert.equal(r.body.code, 'INSUFFICIENT_TOKENS');
  assert.equal(calls.length, 0);
  delete t.deps.aiFetch;
});

test('POST /assistants/covers/generate doğrulama: boş ad, uzun açıklama, bilinmeyen alan → 422', async () => {
  const u = await user('gval');
  for (const b of [{ name: '' }, { name: 'x'.repeat(61) }, { name: 'x', description: 'd'.repeat(161) }, { name: 'x', foo: 1 }]) {
    assert.equal((await t.request('POST', '/assistants/covers/generate', { token: u.token, body: b })).status, 422);
  }
});

// ── performans (BE-24) ──────────────────────────────────────────────────────────

test('performans: 2000 + 2000 asistan satırıyla liste p95 ≤ 120 ms, ≤ 5 sorgu, ≤ 60 KB', async () => {
  const me = await user('perf', { pro: false });
  const other = await user('perfother', { pro: false });
  const base = Date.now();
  await t.seedRows('assistants', 2000, (i) => ({ id: randomUUID(), user_id: other.id, name: `B${i}`, description: 'd', category: 'work',
    instructions: 'y'.repeat(100), starters: '[]', created_at: new Date(base - i * 1000) }));
  await t.seedRows('assistants', 2000, (i) => ({ id: randomUUID(), user_id: me.id, name: `Asistan ${i}`, description: 'açıklama', category: 'work',
    instructions: 'x'.repeat(200), starters: '["a","b"]', created_at: new Date(base - i * 60_000), deleted_at: i < 1950 ? new Date() : null }));
  const fileId = await addFile(me.id, 'p.txt', 'p');
  const first = await t.deps.db.one('SELECT id FROM assistants WHERE user_id = ? AND deleted_at IS NULL LIMIT 1', [me.id]);
  await t.deps.db.run('INSERT INTO assistant_files (assistant_id, file_id) VALUES (?, ?)', [first.id, fileId]);

  const p = await t.perf('GET', '/assistants', { token: me.token });
  assert.ok(p.p95 <= 120, `p95 ${p.p95} ms`);
  assert.ok(p.maxQueries <= 5, `istek başına ${p.maxQueries} sorgu (N+1?)`);
  assert.ok(p.bytes <= 60_000, `cevap ${p.bytes} bayt`);
  const r = await t.request('GET', '/assistants', { token: me.token });
  assert.equal(r.body.data.items.filter((a) => a.is_mine).length, 50);
  assert.equal(r.body.data.items.find((a) => a.id === first.id).knowledge_files.length, 1);

  const c = await t.perf('GET', '/assistants/covers', { token: me.token });
  assert.ok(c.p95 <= 120 && c.maxQueries <= 5 && c.bytes <= 60_000);
});
