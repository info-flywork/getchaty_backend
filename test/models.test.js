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

const OK_REPLY = { choices: [{ message: { content: ' Merhaba ', annotations: [{ type: 'url_citation', url_citation: { title: 'Kaynak', url: 'https://example.com/a' } }] } }] };
/** Sahte OpenRouter: istekleri `calls` listesine yazar, sırayla `steps` cevaplarını verir */
function fakeFetch(steps) {
  const calls = [];
  const f = async (url, init) => {
    calls.push({ url, body: init?.body ? JSON.parse(init.body) : null, headers: init?.headers });
    const s = steps[Math.min(calls.length - 1, steps.length - 1)];
    if (s instanceof Error) throw s;
    return { ok: s.status === undefined || s.status < 400, status: s.status ?? 200, json: async () => s.json };
  };
  return { f, calls };
}
/** @param {number} status @param {string} [code] */
const is = (status, code) => (/** @type {any} */ e) => e.status === status && (!code || e.code === code);
const model = { upstream_model: 'openai/gpt-5' };

test('GET /models kimlik ister', async () => {
  assert.equal((await t.request('GET', '/models')).status, 401);
});

test('GET /models sözleşmeye uyar (mock alanları)', async () => {
  const r = await t.request('GET', '/models', { token: 'test:a' });
  assert.equal(r.status, 200);
  assertShape(r.body.data, fixture('models.json'));
  assert.equal(r.body.data.items.length, 19);
  assert.equal(r.body.data.next_cursor, null);
  assert.equal(r.headers.get('cache-control'), 'public, max-age=300');
});

test('GET /models: iç alanlar cevapta yok, mock kimlikleri korunur', async () => {
  const r = await t.request('GET', '/models', { token: 'test:a' });
  for (const m of r.body.data.items) {
    assert.ok(!('upstream_model' in m) && !('is_active' in m));
    assert.equal(typeof m.requires_premium, 'boolean');
  }
  const byId = Object.fromEntries(r.body.data.items.map((m) => [m.id, m]));
  assert.equal(byId['gpt-6-astra'].requires_premium, true);
  // Fiyatlandırma v2: ücretsiz katmanda yalnız hızlı (0 token) modeller
  for (const id of ['gpt-5-4-nano', 'deepseek-v4-1-flash', 'gemini-3-8-flash']) {
    assert.equal(byId[id].requires_premium, false, id);
    assert.equal(byId[id].token_cost, 0, id);
  }
  assert.equal(byId['gpt-5-6'].requires_premium, true);
  assert.equal(byId['claude-sonnet-5-5'].requires_premium, true);
  assert.equal(byId['claude-opus-5-5'].token_cost, 6);
  const ids = r.body.data.items.map((m) => m.id);
  for (const m of fixture('models.json').items) assert.ok(ids.includes(m.id), m.id);
  assert.ok(ids.includes('gpt-5-6') && ids.includes('claude-sonnet-5') && ids.includes('gemini-3-pro'));
});

test('GET /models: tagline kullanıcının dilinde, bilinmeyen dil en\'e düşer; ikinci istek veritabanına gitmez', async () => {
  await t.request('GET', '/models', { token: 'test:tr1' });
  await t.deps.db.run("UPDATE users SET locale = 'de' WHERE firebase_uid = 'tr1'");
  const de = await t.request('GET', '/models', { token: 'test:tr1' });
  assert.equal(de.body.data.items[0].tagline, 'Aktuelles Katalogmodell');
  await t.deps.db.run("UPDATE users SET locale = 'xx' WHERE firebase_uid = 'tr1'");
  const xx = await t.request('GET', '/models', { token: 'test:tr1' });
  assert.equal(xx.body.data.items[0].tagline, 'Current catalog model');
  const again = await t.request('GET', '/models', { token: 'test:tr1' });
  assert.equal(again.queries, 1); // yalnızca kullanıcı doğrulaması; katalog önbellekten
});

test('GET /models: pasif model listede yok (önbellek temizlenince)', async () => {
  await t.deps.db.run("UPDATE ai_models SET is_active = 0 WHERE id = 'kimi-k3'");
  t.deps.cache.invalidate('models');
  const r = await t.request('GET', '/models', { token: 'test:a' });
  assert.ok(!r.body.data.items.some((m) => m.id === 'kimi-k3'));
  await t.deps.db.run("UPDATE ai_models SET is_active = 1 WHERE id = 'kimi-k3'");
  t.deps.cache.invalidate('models');
});

test('resolve / assertUsable: pasif → 422, premium modeli ücretsiz kullanıcı → 403, hızlı model serbest', async () => {
  const svc = t.deps.models;
  await assert.rejects(() => svc.resolve('yok-boyle-model'), is(422, 'MODEL_UNAVAILABLE'));
  await t.request('GET', '/models', { token: 'test:free' });
  const free = await t.deps.db.one("SELECT id FROM users WHERE firebase_uid = 'free'");
  const pro = await svc.resolve('gpt-6-astra');
  await assert.rejects(() => svc.assertUsable(free, pro), is(403, 'PREMIUM_REQUIRED'));
  await svc.assertUsable(free, await svc.resolve('gpt-5-4-nano'));
  const sonnet = await svc.resolve('claude-sonnet-5-5');
  await assert.rejects(() => svc.assertUsable(free, sonnet), is(403, 'PREMIUM_REQUIRED'));
  await t.deps.db.run("INSERT INTO entitlements (user_id, entitlement) VALUES (?, 'premium')", [free.id]);
  await svc.assertUsable(free, pro);
});

test('chat: anahtar yoksa 503 AI_NOT_CONFIGURED', async () => {
  delete process.env.OPENROUTER_API_KEY;
  await assert.rejects(() => t.deps.models.chat({ model, messages: [{ role: 'user', content: 'x' }] }),
    is(503, 'AI_NOT_CONFIGURED'));
});

test('chat: istek biçimi (sistem, görsel, web araması) ve cevap ayrıştırma', async () => {
  process.env.OPENROUTER_API_KEY = 'sk-test';
  const { f, calls } = fakeFetch([{ json: OK_REPLY }]);
  t.deps.aiFetch = f;
  const r = await t.deps.models.chat({ model, system: 'Sen yardımcısın', messages: [{ role: 'user', content: 'Selam' }],
    webSearch: true, images: ['https://cdn.example.com/a.webp'], maxTokens: 100 });
  assert.equal(r.content, 'Merhaba');
  assert.deepEqual(r.sources, [{ title: 'Kaynak', url: 'https://example.com/a' }]);
  assert.ok(r.latency_ms >= 0);
  assert.equal(calls[0].url, 'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(calls[0].body.model, 'openai/gpt-5');
  assert.deepEqual(calls[0].body.plugins, [{ id: 'web' }]);
  assert.equal(calls[0].body.messages[0].role, 'system');
  assert.equal(calls[0].body.messages[1].content[1].type, 'image_url');
  delete t.deps.aiFetch;
});

test('chat: 429 → bir kez tekrar, sonra 503 AI_BUSY; 500 → 502; boş cevap → 502 AI_EMPTY_REPLY; uzun cevap kırpılır', async () => {
  process.env.OPENROUTER_API_KEY = 'sk-test';
  t.deps.aiRetryMs = 1;
  const msgs = [{ role: 'user', content: 'x' }];
  let h = fakeFetch([{ status: 429, json: {} }, { json: OK_REPLY }]);
  t.deps.aiFetch = h.f;
  assert.equal((await t.deps.models.chat({ model, messages: msgs })).content, 'Merhaba');
  assert.equal(h.calls.length, 2);
  h = fakeFetch([{ status: 429, json: {} }]);
  t.deps.aiFetch = h.f;
  await assert.rejects(() => t.deps.models.chat({ model, messages: msgs }), is(503, 'AI_BUSY'));
  assert.equal(h.calls.length, 2);
  h = fakeFetch([{ status: 400, json: {} }]);
  t.deps.aiFetch = h.f;
  await assert.rejects(() => t.deps.models.chat({ model, messages: msgs }), is(502, 'AI_UPSTREAM_ERROR'));
  assert.equal(h.calls.length, 1); // 4xx tekrar denenmez
  h = fakeFetch([new Error('ağ')]);
  t.deps.aiFetch = h.f;
  await assert.rejects(() => t.deps.models.chat({ model, messages: msgs }), is(502, 'AI_UPSTREAM_ERROR'));
  h = fakeFetch([{ json: { choices: [{ message: { content: '  ' } }] } }]);
  t.deps.aiFetch = h.f;
  await assert.rejects(() => t.deps.models.chat({ model, messages: msgs }), is(502, 'AI_EMPTY_REPLY'));
  h = fakeFetch([{ json: { sacma: true } }]);
  t.deps.aiFetch = h.f;
  await assert.rejects(() => t.deps.models.chat({ model, messages: msgs }), is(502, 'AI_UPSTREAM_ERROR'));
  h = fakeFetch([{ json: { choices: [{ message: { content: 'a'.repeat(40_000) } }] } }]);
  t.deps.aiFetch = h.f;
  assert.equal((await t.deps.models.chat({ model, messages: msgs })).content.length, 32_000);
  delete t.deps.aiFetch;
  delete t.deps.aiRetryMs;
});

test('image: data URL → Buffer; görsel yoksa 502', async () => {
  process.env.OPENROUTER_API_KEY = 'sk-test';
  const png = Buffer.from('PNGDATA');
  let h = fakeFetch([{ json: { choices: [{ message: { content: '', images: [{ image_url: { url: `data:image/png;base64,${png.toString('base64')}` } }] } }] } }]);
  t.deps.aiFetch = h.f;
  const out = await t.deps.models.image({ prompt: 'kedi', aspectRatio: '1:1' });
  assert.deepEqual(out, png);
  assert.deepEqual(h.calls[0].body.modalities, ['image', 'text']);
  h = fakeFetch([{ json: OK_REPLY }]);
  t.deps.aiFetch = h.f;
  await assert.rejects(() => t.deps.models.image({ prompt: 'kedi' }), is(502));
  delete t.deps.aiFetch;
});

test('transcribe: ses eki input_audio olarak gider, metin döner', async () => {
  process.env.OPENROUTER_API_KEY = 'sk-test';
  const h = fakeFetch([{ json: { choices: [{ message: { content: 'merhaba dünya' } }] } }]);
  t.deps.aiFetch = h.f;
  assert.equal(await t.deps.models.transcribe(Buffer.from('abc'), 'audio/mp4'), 'merhaba dünya');
  const part = h.calls[0].body.messages[0].content[1];
  assert.equal(part.type, 'input_audio');
  assert.equal(part.input_audio.format, 'm4a');
  delete t.deps.aiFetch;
});

test('video: anahtar yoksa 503 VIDEO_NOT_CONFIGURED; kuyruk akışı MP4 döner', async () => {
  delete process.env.FAL_KEY;
  await assert.rejects(() => t.deps.models.video({ prompt: 'x' }), is(503, 'VIDEO_NOT_CONFIGURED'));
  process.env.FAL_KEY = 'fal-test';
  t.deps.aiPollMs = 1;
  const h = fakeFetch([
    { json: { request_id: 'r1', status_url: 'https://queue.fal.run/m/requests/r1/status', response_url: 'https://queue.fal.run/m/requests/r1' } },
    { json: { status: 'IN_QUEUE' } },
    { json: { status: 'COMPLETED' } },
    { json: { video: { url: 'https://v3.fal.media/files/x.mp4' } } },
  ]);
  t.deps.aiFetch = h.f;
  t.deps.videoDownload = async (u) => { assert.equal(u, 'https://v3.fal.media/files/x.mp4'); return { status: 200, body: Buffer.from('MP4') }; };
  const out = await t.deps.models.video({ prompt: 'dalga', durationSec: 5, aspectRatio: '9:16', motion: 'yavaş zoom' });
  assert.equal(out.toString(), 'MP4');
  assert.match(h.calls[0].url, /^https:\/\/queue\.fal\.run\//);
  assert.equal(h.calls[0].headers.Authorization, 'Key fal-test');
  assert.match(h.calls[0].body.prompt, /yavaş zoom/);
  // Kling 2.6 Pro, sessiz (sesli üretim iki kat ücretli)
  assert.match(h.calls[0].url, /kling-video\/v2\.6\/pro\/text-to-video$/);
  assert.equal(h.calls[0].body.generate_audio, false);
  assert.equal(h.calls[0].body.aspect_ratio, '9:16');
  for (const k of ['aiFetch', 'aiPollMs', 'videoDownload']) delete t.deps[k];
  delete process.env.FAL_KEY;
});

test('sync_models: listede olmayan upstream_model pasifleşir (tekrar çalıştırılabilir)', async () => {
  const { deactivateMissing } = require('../scripts/sync_models');
  const known = new Set((await t.deps.db.query('SELECT upstream_model FROM ai_models')).map((r) => r.upstream_model));
  known.delete('moonshotai/kimi-k2');
  assert.deepEqual(await deactivateMissing(t.deps.db, known), ['kimi-k3']);
  assert.deepEqual(await deactivateMissing(t.deps.db, known), []);
  await t.deps.db.run("UPDATE ai_models SET is_active = 1 WHERE id = 'kimi-k3'");
});
