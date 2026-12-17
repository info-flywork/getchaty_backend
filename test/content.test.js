'use strict';

// Üretildi: tools/backend_stub.py — kimlik testleri hazır; sözleşme / iş kuralı / sahiplik / performans testlerini yaz
// (todo olanları gerçek teste çevir — altın örnek templates/node_backend_example/test/notes.test.js).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test, before, after } = require('node:test');
const { randomUUID } = require('node:crypto');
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

const AUTH = { token: 'test:a' };

for (const [url] of [['/content/faq'], ['/content/apps'], ['/content/release-notes'], ['/voices']]) {
  test(`GET ${url} kimlik ister`, async () => {
    assert.equal((await t.request('GET', url)).status, 401);
  });
}

test('POST /feedback kimlik ister', async () => {
  assert.equal((await t.request('POST', '/feedback', { body: { kind: 'bug', text: 'abc' } })).status, 401);
});

test('GET /content/faq sözleşmeye uyar, sort_order sırası', async () => {
  const r = await t.request('GET', '/content/faq', AUTH);
  assert.equal(r.status, 200);
  assertShape(r.body.data, fixture('faq.json'));
  assert.deepEqual(r.body.data.items.map((x) => x.id), ['premium_features', 'cancel_subscription', 'chat_storage', 'models', 'image_limits']);
  assert.equal(r.body.data.items[0].question, 'Premium neleri kapsıyor?'); // varsayılan dil tr
});

test('SSS kullanıcının dilinde; bilinmeyen dil en\'e düşer; ikinci istek veritabanına gitmez', async () => {
  await t.request('PATCH', '/account', { token: 'test:en', body: { locale: 'en' } });
  const en = await t.request('GET', '/content/faq', { token: 'test:en' });
  assert.equal(en.body.data.items[0].question, 'What does Premium include?');
  await t.request('PATCH', '/account', { token: 'test:ja', body: { locale: 'ja' } });
  const ja = await t.request('GET', '/content/faq', { token: 'test:ja' });
  assert.match(ja.body.data.items[0].question, /Premium/);
  assert.notEqual(ja.body.data.items[0].question, en.body.data.items[0].question);
  await t.request('PATCH', '/account', { token: 'test:xx', body: { locale: 'xx' } });
  const xx = await t.request('GET', '/content/faq', { token: 'test:xx' });
  assert.equal(xx.body.data.items[0].question, en.body.data.items[0].question);
  // kalan tek sorgu kimlik doğrulamanın kullanıcı okuması; içerik sorgusu yok
  assert.ok((await t.request('GET', '/content/faq', { token: 'test:en' })).queries <= 1);
});

test('GET /content/apps sözleşmeye uyar; android mağaza adresi yoksa ios\'a düşer', async () => {
  const r = await t.request('GET', '/content/apps', AUTH);
  assert.equal(r.status, 200);
  assertShape(r.body.data, fixture('apps.json'));
  assert.equal(r.body.data.items.length, 10);
  assert.equal(r.body.data.items[0].store_url, 'https://fly-work.com/mindcoach/download/');
  await t.deps.db.run("UPDATE flywork_apps SET store_url_android = NULL WHERE id = 'mindcoach'");
  t.deps.cache.invalidate('content');
  const a = await t.request('GET', '/content/apps', { ...AUTH, headers: { 'X-Platform': 'android' } });
  assert.equal(a.body.data.items[0].store_url, 'https://fly-work.com/mindcoach/download/');
  await t.deps.db.run("UPDATE flywork_apps SET store_url_android = 'https://play.google.com/store/apps/details?id=x' WHERE id = 'lingola'");
  t.deps.cache.invalidate('content');
  const a2 = await t.request('GET', '/content/apps', { token: 'test:a', headers: { 'User-Agent': 'Dart/3 (android)' } });
  assert.equal(a2.body.data.items.find((x) => x.id === 'lingola').store_url, 'https://play.google.com/store/apps/details?id=x');
  const i2 = await t.request('GET', '/content/apps', AUTH);
  assert.equal(i2.body.data.items.find((x) => x.id === 'lingola').store_url, 'https://fly-work.com/lingola/download/');
});

test('GET /content/release-notes sözleşmeye uyar; en yeni is_current', async () => {
  const r = await t.request('GET', '/content/release-notes', AUTH);
  assert.equal(r.status, 200);
  assertShape(r.body.data, fixture('release_notes.json'));
  assert.deepEqual(r.body.data.items.map((x) => x.version), ['2.4', '2.3', '2.2', '2.1']);
  assert.deepEqual(r.body.data.items.map((x) => x.is_current), [true, false, false, false]);
  assert.equal(r.body.data.items[0].highlights.length, 3);
  assert.equal(r.body.data.next_cursor, null);
});

test('GET /voices sözleşmeye uyar; echo nötr', async () => {
  const r = await t.request('GET', '/voices', AUTH);
  assert.equal(r.status, 200);
  assertShape(r.body.data, fixture('voices.json'));
  assert.deepEqual(r.body.data.items.map((x) => x.id), ['nova', 'atlas', 'lyra', 'orion', 'echo']);
  assert.equal(r.body.data.items[4].gender, 'neutral');
});

test('POST /feedback sözleşmeye uyar (data null) ve kaydeder', async () => {
  const r = await t.request('POST', '/feedback', { token: 'test:fb', body: { kind: 'bug', text: 'Bir hata var' } });
  assert.equal(r.status, 200);
  assertShape(r.body.data, fixture('ok.json'));
  assert.equal(r.body.data, null);
  const u = await t.deps.db.one('SELECT id FROM users WHERE firebase_uid = ?', ['fb']);
  const row = await t.deps.db.one('SELECT kind, text, app_locale FROM feedback WHERE user_id = ?', [u.id]);
  assert.equal(row.kind, 'bug');
  assert.equal(row.text, 'Bir hata var');
});

test('POST /feedback: değerlendirme metinsiz olabilir; diğer türde metin ≥ 3', async () => {
  assert.equal((await t.request('POST', '/feedback', { token: 'test:fb2', body: { kind: 'rating_5', text: '' } })).status, 200);
  assert.equal((await t.request('POST', '/feedback', { token: 'test:fb2', body: { kind: 'bug', text: 'ab' } })).status, 422);
});

test('POST /feedback doğrulama: kind biçimi, uzun metin, fazla alan, kötü medya kimliği', async () => {
  const bad = async (body) => (await t.request('POST', '/feedback', { token: 'test:fb3', body })).status;
  assert.equal(await bad({ kind: 'Bug!', text: 'abc' }), 422);
  assert.equal(await bad({ kind: 'bug', text: 'x'.repeat(4001) }), 422);
  assert.equal(await bad({ kind: 'bug', text: 'abc', user_id: 'başkası' }), 422);
  assert.equal(await bad({ kind: 'bug', text: 'abc', screenshot_media_id: 'yok' }), 422);
});

test('POST /feedback: ekran görüntüsü kullanıcının kendi medyası olmalı (A → B 404)', async () => {
  await t.request('GET', '/content/faq', { token: 'test:owner' });
  const owner = await t.deps.db.one('SELECT id FROM users WHERE firebase_uid = ?', ['owner']);
  const mediaId = randomUUID();
  await t.deps.db.run(
    "INSERT INTO media (id, user_id, kind, path_full, path_thumb, width, height, blurhash, bytes) VALUES (?, ?, 'feedback', 'a/f.webp', 'a/t.webp', 10, 10, 'LEHV6nWB2yk8pyo0adR*.7kCMdnj', 10)",
    [mediaId, owner.id],
  );
  const ok = await t.request('POST', '/feedback', { token: 'test:owner', body: { kind: 'bug', text: 'görüntülü', screenshot_media_id: mediaId } });
  assert.equal(ok.status, 200);
  const stolen = await t.request('POST', '/feedback', { token: 'test:intruder', body: { kind: 'bug', text: 'görüntülü', screenshot_media_id: mediaId } });
  assert.equal(stolen.status, 404);
  assert.equal(stolen.body.code, 'MEDIA_NOT_FOUND');
  const missing = await t.request('POST', '/feedback', { token: 'test:owner', body: { kind: 'bug', text: 'görüntülü', screenshot_media_id: randomUUID() } });
  assert.equal(missing.status, 404);
});

test('POST /feedback: saatte 10 sınırı', async () => {
  let last = 0;
  for (let i = 0; i < 11; i++) {
    last = (await t.request('POST', '/feedback', { token: 'test:spam', body: { kind: 'idea', text: `fikir ${i}` } })).status;
  }
  assert.equal(last, 429);
});

test('performans: sabit içerik listeleri (büyük tabloda da hızlı, ≤ 5 sorgu)', async () => {
  // Önbelleği her turda boşalt: asıl sorgu yolu ölçülsün
  const seed = async (table, mk) => t.seedRows(table, 2000, mk);
  const i18n = (o) => JSON.stringify({ en: o, tr: o });
  await seed('faq_items', (i) => ({ id: `perf_${i}`, i18n: i18n({ question: `q${i}`, answer: `a${i}` }), sort_order: 1000 + i }));
  await seed('flywork_apps', (i) => ({ id: `perf_${i}`, name: `App ${i}`, i18n: i18n({ tagline: 't' }), icon_url: 'x', store_url_ios: 'https://x', sort_order: 1000 + i }));
  await seed('release_notes', (i) => ({ version: `9.${i}`, released_at: new Date(Date.UTC(2020, 0, 1) + i * 60000), i18n: i18n([{ title: 't', body: 'b', icon_key: 'chat' }]) }));
  await seed('voices', (i) => ({ id: `perf_${i}`, name: `V${i}`, i18n: i18n({ description: 'd' }), sort_order: 1000 + i }));
  t.deps.cache.invalidate('content');
  try {
    for (const url of ['/content/faq', '/content/apps', '/content/release-notes', '/voices']) {
      t.deps.cache.invalidate('content');
      const first = await t.request('GET', url, { token: 'test:perf' });
      assert.equal(first.status, 200);
      assert.ok(first.queries <= 5, `${url} ${first.queries} sorgu`);
      const p = await t.perf('GET', url, { token: 'test:perf' });
      assert.ok(p.p95 <= 120, `${url} p95 ${p.p95}`);
      assert.ok(p.maxQueries <= 5, `${url} ${p.maxQueries} sorgu`);
      assert.ok(p.bytes <= 60_000, `${url} ${p.bytes} bayt`);
    }
  } finally {
    await t.deps.db.run("DELETE FROM faq_items WHERE id LIKE 'perf\\_%'");
    await t.deps.db.run("DELETE FROM flywork_apps WHERE id LIKE 'perf\\_%'");
    await t.deps.db.run("DELETE FROM release_notes WHERE version LIKE '9.%'");
    await t.deps.db.run("DELETE FROM voices WHERE id LIKE 'perf\\_%'");
    t.deps.cache.invalidate('content');
  }
});

test('POST /voices/speech: Pro ister, sesi üretip adres döner', async () => {
  const calls = [];
  const s = await setup({ overrides: { speech: { enabled: true, synthesize: async (v, txt) => { calls.push([v, txt]); return `https://cdn/x/${v}.mp3`; } } } });
  try {
    const auth = { token: 'test:tts' };
    const free = await s.request('POST', '/voices/speech', { ...auth, body: { voice_id: 'nova', text: 'Merhaba' } });
    assert.equal(free.status, 403);
    const me = await s.request('GET', '/voices', auth);
    assert.equal(me.status, 200);
    const u = await s.deps.db.one("SELECT id FROM users WHERE firebase_uid = 'tts'");
    await s.deps.db.run("INSERT INTO entitlements (user_id, entitlement) VALUES (?, 'premium')", [u.id]);
    const start = await s.deps.wallet.balance(u);
    const ok = await s.request('POST', '/voices/speech', { ...auth, body: { voice_id: 'orion', text: 'Merhaba' } });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.data.url, 'https://cdn/x/orion.mp3');
    assert.deepEqual(calls, [['orion', 'Merhaba']]);
    // her 100 karakter 1 token (en az 1)
    assert.equal(await s.deps.wallet.balance(u), start - 1);
    assert.equal((await s.request('POST', '/voices/speech', { ...auth, body: { voice_id: 'orion', text: 'a'.repeat(250) } })).status, 200);
    assert.equal(await s.deps.wallet.balance(u), start - 4);
    // ses servisi hata verirse token iade edilir
    s.deps.speech.synthesize = async () => { throw new Error('eleven down'); };
    assert.equal((await s.request('POST', '/voices/speech', { ...auth, body: { voice_id: 'orion', text: 'Merhaba' } })).status, 500);
    assert.equal(await s.deps.wallet.balance(u), start - 4);
    const bad = await s.request('POST', '/voices/speech', { ...auth, body: { voice_id: 'yok', text: 'Merhaba' } });
    assert.equal(bad.status, 404);
  } finally {
    await s.close();
  }
});

test('POST /voices/transcribe: Pro ister, kaydı yazıya çevirir', async () => {
  const calls = [];
  const s = await setup({
    overrides: {
      speech: {
        enabled: true,
        synthesize: async () => '',
        transcribe: async (buf, lang) => { calls.push([buf.toString(), lang]); return 'makarna tarifi'; },
      },
    },
  });
  try {
    const auth = { token: 'test:stt' };
    const body = { audio_base64: Buffer.from('fake-audio-bytes-123').toString('base64'), language: 'tr' };
    const free = await s.request('POST', '/voices/transcribe', { ...auth, body });
    assert.equal(free.status, 403);
    const u = await s.deps.db.one("SELECT id FROM users WHERE firebase_uid = 'stt'");
    await s.deps.db.run("INSERT INTO entitlements (user_id, entitlement) VALUES (?, 'premium')", [u.id]);
    const ok = await s.request('POST', '/voices/transcribe', { ...auth, body });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.data.text, 'makarna tarifi');
    assert.deepEqual(calls, [['fake-audio-bytes-123', 'tr']]);
  } finally {
    await s.close();
  }
});
