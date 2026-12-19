'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { test, before, after } = require('node:test');
const sharp = /** @type {typeof import('sharp').default} */ (/** @type {any} */ (require('sharp')));
const { setup } = require('./helpers');

/** @type {Awaited<ReturnType<typeof setup>>} */
let t;
before(async () => {
  t = await setup({ config: { MEDIA_DRIVER: 'memory' } });
  t.deps.aiRetryMs = 1;
  t.deps.aiPollMs = 1;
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

// ---- yardımcılar ----

/** Kullanıcıyı oluşturur, satırını döner */
async function userOf(uid) {
  await t.request('GET', `/media/${randomUUID()}`, { token: `test:${uid}` });
  return t.deps.db.one('SELECT * FROM users WHERE firebase_uid = ?', [uid]);
}

/** Pro + satın alınmış token (başlangıç bakiyesi belli olsun) */
async function fund(user, purchased = 100) {
  // token yolu yalnız Pro'da (ücretsiz kullanıcı token değil hak kullanır) → Pro yap, plan hakkını sıfırla
  await t.deps.db.run(
    "INSERT INTO entitlements (user_id, entitlement, product_id, store, expires_at) SELECT ?, 'premium', 'x', 'APP_STORE', ? FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM entitlements WHERE user_id = ?)",
    [user.id, new Date(Date.now() + 90 * 86_400_000), user.id],
  );
  await t.deps.wallet.balance(user);
  await t.deps.db.run('UPDATE token_wallets SET free_balance = 0, plan_balance = 0, purchased_balance = ? WHERE user_id = ?', [purchased, user.id]);
}

/** Kullanıcının yüklediği medya (kaynak görsel) */
async function addMedia(user) {
  const id = randomUUID();
  await t.deps.db.run(
    'INSERT INTO media (id, user_id, kind, path_full, path_thumb, width, height, blurhash, bytes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [id, user.id, 'images', `images/${id}-1080.webp`, `images/${id}-320.webp`, 10, 10, 'L00000fQfQfQ', 100]);
  return id;
}

const png = () => sharp({ create: { width: 64, height: 48, channels: 3, background: '#ff8800' } }).png().toBuffer();
const reply = (json, status = 200) => ({ ok: status < 400, status, json: async () => json });

/** İçerik güvenliği sınıflandırıcısı çağrısı mı (moderation modülü) */
const isModeration = (body) => JSON.stringify(body.messages ?? '').includes('content-safety classifier');
/** Sınıflandırıcının cevabı (test değiştirebilir) */
let moderationVerdict = { allowed: true, category: 'none' };
/** @type {any[]} */
const moderationCalls = [];

/** OpenRouter sahtesi: görsel / metin cevabı; `gate` verilirse cevap ondan sonra döner
 * @param {{ failWith?: number, gate?: Promise<void>, text?: string }} [o] */
async function fakeAi({ failWith, gate, text = 'iyileştirilmiş istem' } = {}) {
  const img = (await png()).toString('base64');
  const calls = [];
  t.deps.aiFetch = async (url, init) => {
    const body = JSON.parse(init.body);
    if (isModeration(body)) {
      moderationCalls.push(body);
      return reply({ choices: [{ message: { content: JSON.stringify(moderationVerdict) } }] });
    }
    calls.push({ url, body });
    if (gate) await gate;
    if (failWith) return reply({}, failWith);
    if (body.modalities) return reply({ choices: [{ message: { content: '', images: [{ image_url: { url: `data:image/png;base64,${img}` } }] } }] });
    return reply({ choices: [{ message: { content: text } }] });
  };
  return calls;
}

/** Görev bitene (done / failed) kadar bekler */
async function waitTask(token, id) {
  for (let i = 0; i < 200; i += 1) {
    const r = await t.request('GET', `/jobs/${id}`, { token });
    if (r.body.data.status === 'done' || r.body.data.status === 'failed') return r.body.data;
    await new Promise((ok) => setTimeout(ok, 25));
  }
  throw new Error('görev bitmedi');
}

const code = (r) => r.body?.error?.code ?? r.body?.code;

// ---- kimlik ----

test('POST /studio/images kimlik ister', async () => {
  assert.equal((await t.request('POST', '/studio/images')).status, 401);
});

test('POST /studio/transforms kimlik ister', async () => {
  assert.equal((await t.request('POST', '/studio/transforms')).status, 401);
});

test('POST /studio/videos kimlik ister', async () => {
  assert.equal((await t.request('POST', '/studio/videos')).status, 401);
});

test('POST /studio/prompts/enhance kimlik ister', async () => {
  assert.equal((await t.request('POST', '/studio/prompts/enhance')).status, 401);
});

test('GET /media/:id kimlik ister', async () => {
  assert.equal((await t.request('GET', '/media/x1')).status, 401);
});

test('POST /media/:id/save kimlik ister', async () => {
  assert.equal((await t.request('POST', '/media/x1/save')).status, 401);
});

test('POST /jobs/:id/cancel kimlik ister', async () => {
  assert.equal((await t.request('POST', '/jobs/x1/cancel')).status, 401);
});

// ---- görsel üretme ----

test('POST /studio/images: 202 + sözleşme; iş biter, medya detayı ve sayaç yazılır, token 10 düşer', async () => {
  process.env.OPENROUTER_API_KEY = 'sk-test';
  const token = 'test:img1';
  const user = await userOf('img1');
  await fund(user);
  const calls = await fakeAi();
  const r = await t.request('POST', '/studio/images', { token, body: { prompt: 'Sisli göl kenarında kulübe', aspect_ratio: '16:9' } });
  assert.equal(r.status, 202);
  assertShape(r.body.data, fixture('studio_job_image.json'));
  assert.equal(r.body.data.tool, 'image_generator');
  assert.equal(r.body.data.token_cost, 10);
  assert.equal(r.body.data.style_label, null);
  assert.equal(r.body.data.status, 'queued');
  assert.equal(await t.deps.wallet.balance(user), 90);

  const job = await waitTask(token, r.body.data.task_id);
  assert.equal(job.status, 'done', job.error);
  assert.equal(calls[0].body.image_config.aspect_ratio, '16:9');
  const m = await t.request('GET', `/media/${job.result.media_id}`, { token });
  assert.equal(m.status, 200);
  assertShape(m.body.data, fixture('generated_media.json'));
  assert.equal(m.body.data.tool, 'image_generator');
  assert.equal(m.body.data.kind, 'image');
  assert.equal(m.body.data.is_saved, false);
  assert.equal(m.body.data.token_cost, 10);
  assert.ok(m.body.data.url.includes('studio/images/'));
  assert.ok(t.deps.storage.files.size >= 2);
  const prof = await t.deps.db.one('SELECT image_count FROM user_profiles WHERE user_id = ?', [user.id]);
  assert.equal(prof.image_count, 1);
});

test('POST /studio/images: doğrulama — kısa istem, bilinmeyen oran, izinsiz alan → 422', async () => {
  const token = 'test:imgval';
  for (const body of [
    { prompt: 'ab', aspect_ratio: '1:1' },
    { prompt: 'geçerli istem', aspect_ratio: '3:2' },
    { prompt: 'x'.repeat(2001), aspect_ratio: '1:1' },
    { prompt: 'geçerli istem', aspect_ratio: '1:1', user_id: 'başkası' },
  ]) {
    assert.equal((await t.request('POST', '/studio/images', { token, body })).status, 422);
  }
});

test('POST /studio/images: anahtar yoksa 503 AI_NOT_CONFIGURED, token harcanmaz', async () => {
  const user = await userOf('img503');
  await fund(user);
  delete process.env.OPENROUTER_API_KEY;
  const r = await t.request('POST', '/studio/images', { token: 'test:img503', body: { prompt: 'bir kedi', aspect_ratio: '1:1' } });
  assert.equal(r.status, 503);
  assert.equal(code(r), 'AI_NOT_CONFIGURED');
  assert.equal(await t.deps.wallet.balance(user), 100);
});

test('POST /studio/images: bakiye yetmezse 402 INSUFFICIENT_TOKENS', async () => {
  process.env.OPENROUTER_API_KEY = 'sk-test';
  const user = await userOf('img402');
  await fund(user, 3);
  const r = await t.request('POST', '/studio/images', { token: 'test:img402', body: { prompt: 'bir kedi', aspect_ratio: '1:1' } });
  assert.equal(r.status, 402);
  assert.equal(code(r), 'INSUFFICIENT_TOKENS');
});

test('sahiplik: başkasının referans / kaynak medyası 404 MEDIA_NOT_FOUND, token harcanmaz', async () => {
  process.env.OPENROUTER_API_KEY = 'sk-test';
  const owner = await userOf('own_a');
  const thief = await userOf('own_b');
  await fund(thief);
  const mediaId = await addMedia(owner);
  /** @type {[string, any][]} */
  const cases = [
    ['/studio/images', { prompt: 'bir kedi', aspect_ratio: '1:1', reference_media_id: mediaId }],
    ['/studio/transforms', { media_id: mediaId, style: 'anime', similarity: 'low' }],
  ];
  for (const [url, body] of cases) {
    const r = await t.request('POST', url, { token: 'test:own_b', body });
    assert.equal(r.status, 404);
    assert.equal(code(r), 'MEDIA_NOT_FOUND');
  }
  assert.equal(await t.deps.wallet.balance(thief), 100);
});

test('ücretsiz: toplam 2 görsel (token 0, üçüncüsü 403 PREMIUM_REQUIRED); başarısız iş hakkı geri verir; video 403', async () => {
  process.env.OPENROUTER_API_KEY = 'sk-test';
  const token = 'test:freeimg';
  const user = await userOf('freeimg');
  const used = async (kind) => Number((await t.deps.db.one('SELECT COUNT(*) AS n FROM free_usage WHERE user_id = ? AND kind = ?', [user.id, kind])).n);
  await fakeAi({ failWith: 400 });
  const bad = await t.request('POST', '/studio/images', { token, body: { prompt: 'bir kedi', aspect_ratio: '1:1' } });
  assert.equal(bad.status, 202);
  assert.equal((await waitTask(token, bad.body.data.task_id)).status, 'failed');
  assert.equal(await used('image'), 0); // başarısız üretim hak yemez

  await fakeAi();
  const r = await t.request('POST', '/studio/images', { token, body: { prompt: 'bir kedi', aspect_ratio: '1:1' } });
  assert.equal(r.status, 202);
  assert.equal(r.body.data.token_cost, 0);
  assert.equal((await waitTask(token, r.body.data.task_id)).status, 'done');
  assert.equal(await t.deps.wallet.balance(user), 10); // token harcanmadı
  const second = await t.request('POST', '/studio/images', { token, body: { prompt: 'bir kuş', aspect_ratio: '1:1' } });
  assert.equal(second.status, 202);
  assert.equal((await waitTask(token, second.body.data.task_id)).status, 'done');
  // hak günlük değil, toplam: ertesi gün de yenilenmez
  await t.deps.db.run('UPDATE free_usage SET created_at = created_at - INTERVAL 1 DAY WHERE user_id = ?', [user.id]);
  const again = await t.request('POST', '/studio/images', { token, body: { prompt: 'bir köpek', aspect_ratio: '1:1' } });
  assert.equal(again.status, 403);
  assert.equal(code(again), 'PREMIUM_REQUIRED');

  const v = await t.request('POST', '/studio/videos', { token, body: { prompt: 'yağmurlu sokak', duration_sec: 5, aspect_ratio: '9:16', motion: 'balanced' } });
  assert.equal(v.status, 403);
  assert.equal(code(v), 'PREMIUM_REQUIRED');
});

test('görsel üretme hatası: görev failed olur, token iade edilir', async () => {
  process.env.OPENROUTER_API_KEY = 'sk-test';
  const user = await userOf('imgfail');
  await fund(user);
  await fakeAi({ failWith: 400 });
  const r = await t.request('POST', '/studio/images', { token: 'test:imgfail', body: { prompt: 'bir kedi', aspect_ratio: '1:1' } });
  const job = await waitTask('test:imgfail', r.body.data.task_id);
  assert.equal(job.status, 'failed');
  assert.equal(await t.deps.wallet.balance(user), 100);
  // yetim temizliği iadeyi ikinci kez vermez
  await t.deps.studio.cleanupFailed();
  assert.equal(await t.deps.wallet.balance(user), 100);
});

// ---- dönüştürme ----

test('POST /studio/transforms: 202 + sözleşme, stil adı kullanıcının dilinde; iş biter, kaynak bağlanır', async () => {
  process.env.OPENROUTER_API_KEY = 'sk-test';
  const token = 'test:tr1';
  const user = await userOf('tr1');
  await fund(user);
  const mediaId = await addMedia(user);
  const calls = await fakeAi();
  const r = await t.request('POST', '/studio/transforms', { token, body: { media_id: mediaId, style: 'photoreal', similarity: 'high' } });
  assert.equal(r.status, 202);
  assertShape(r.body.data, fixture('studio_job_image.json'));
  assert.equal(r.body.data.tool, 'image_transformer');
  assert.equal(r.body.data.style_label, 'Fotogerçekçi');
  assert.equal(r.body.data.token_cost, 10);
  const job = await waitTask(token, r.body.data.task_id);
  assert.equal(job.status, 'done', job.error);
  assert.match(calls[0].body.messages[0].content[0].text, /photorealistic/);
  assert.match(calls[0].body.messages[0].content[0].text, /very close/);
  assert.equal(calls[0].body.messages[0].content[1].type, 'image_url');
  const row = await t.deps.db.one('SELECT tool, style_key, source_media_id FROM generated_media WHERE id = ?', [job.result.media_id]);
  assert.deepEqual({ ...row }, { tool: 'image_transformer', style_key: 'photoreal', source_media_id: mediaId });
  // İngilizce kullanıcıya İngilizce stil adı
  await t.deps.db.run("UPDATE users SET locale = 'en' WHERE id = ?", [user.id]);
  const m = await t.request('GET', `/media/${job.result.media_id}`, { token });
  assert.equal(m.body.data.style_label, 'Photorealistic');
});

test('POST /studio/transforms: bilinmeyen stil / benzerlik → 422', async () => {
  for (const body of [
    { media_id: randomUUID(), style: 'oil', similarity: 'low' },
    { media_id: randomUUID(), style: 'anime', similarity: 'max' },
    { media_id: 'x', style: 'anime', similarity: 'low' },
  ]) {
    assert.equal((await t.request('POST', '/studio/transforms', { token: 'test:trval', body })).status, 422);
  }
});

// ---- video ----

/** fal.ai kuyruk sahtesi + indirme */
function fakeVideo() {
  t.deps.aiFetch = async (url) => {
    if (url.endsWith('/status')) return reply({ status: 'COMPLETED' });
    if (url.includes('/requests/')) return reply({ video: { url: 'https://v3.fal.media/files/x.mp4' } });
    return reply({ request_id: 'r1', status_url: 'https://queue.fal.run/m/requests/r1/status', response_url: 'https://queue.fal.run/m/requests/r1' });
  };
  t.deps.videoDownload = async () => ({ status: 200, body: Buffer.from('MP4DATA') });
}

test('POST /studio/videos: anahtar yoksa 503 VIDEO_NOT_CONFIGURED, token harcanmaz', async () => {
  const user = await userOf('vid503');
  await fund(user);
  delete process.env.FAL_KEY;
  const r = await t.request('POST', '/studio/videos', { token: 'test:vid503',
    body: { prompt: 'yağmurlu sokak', duration_sec: 5, aspect_ratio: '9:16', motion: 'balanced' } });
  assert.equal(r.status, 503);
  assert.equal(code(r), 'VIDEO_NOT_CONFIGURED');
  assert.equal(await t.deps.wallet.balance(user), 100);
});

test('POST /studio/videos: 202 + sözleşme; 10 sn → 180 token; iş biter, MP4 + küçük resim yazılır', async () => {
  process.env.FAL_KEY = 'fal-test';
  const token = 'test:vid1';
  const user = await userOf('vid1');
  await fund(user, 200);
  fakeVideo();
  const r = await t.request('POST', '/studio/videos', { token,
    body: { prompt: 'Yağmurlu gecede neon sokak', duration_sec: 10, aspect_ratio: '9:16', motion: 'dynamic' } });
  assert.equal(r.status, 202);
  assertShape(r.body.data, fixture('studio_job_video.json'));
  assert.equal(r.body.data.tool, 'video_generator');
  assert.equal(r.body.data.token_cost, 180);
  assert.equal(r.body.data.style_label, null);
  assert.equal(await t.deps.wallet.balance(user), 20);
  const job = await waitTask(token, r.body.data.task_id);
  assert.equal(job.status, 'done', job.error);
  const m = await t.request('GET', `/media/${job.result.media_id}`, { token });
  assert.equal(m.body.data.kind, 'video');
  assert.equal(m.body.data.duration_sec, 10);
  assert.ok(m.body.data.url.endsWith('.mp4'));
});

test('POST /studio/videos: süre 7 / hareket bilinmiyor / oran 4:5 → 422', async () => {
  const base = { prompt: 'yağmurlu sokak', duration_sec: 5, aspect_ratio: '9:16', motion: 'balanced' };
  const bads = [{ duration_sec: 7 }, { motion: 'wild' }, { aspect_ratio: '4:5' }, { duration_sec: '5' }];
  for (const [i, bad] of bads.entries()) { // video ucu dakikada 3 istek: her durum ayrı kullanıcı (video yalnız Pro)
    await fund(await userOf(`vidval${i}`));
    assert.equal((await t.request('POST', '/studio/videos', { token: `test:vidval${i}`, body: { ...base, ...bad } })).status, 422);
  }
});

// ---- istem iyileştirme ----

test('POST /studio/prompts/enhance: sözleşme, ≤ 600 karakter, ücretsiz', async () => {
  process.env.OPENROUTER_API_KEY = 'sk-test';
  const user = await userOf('enh1');
  await fund(user);
  const calls = await fakeAi({ text: `"${'a'.repeat(900)}"` });
  const r = await t.request('POST', '/studio/prompts/enhance', { token: 'test:enh1', body: { prompt: 'bir kedi', tool: 'image_generator' } });
  assert.equal(r.status, 200);
  assertShape(r.body.data, fixture('studio_prompt_enhance.json'));
  assert.equal(r.body.data.prompt.length, 600);
  assert.match(calls[0].body.messages[0].content, /ISO code "tr"/);
  assert.equal(await t.deps.wallet.balance(user), 100);
});

test('POST /studio/prompts/enhance: doğrulama 422; anahtar yoksa 503 AI_NOT_CONFIGURED', async () => {
  for (const body of [{ prompt: '', tool: 'image_generator' }, { prompt: 'x', tool: 'audio' }, { prompt: 'x'.repeat(2001), tool: 'image_generator' }]) {
    assert.equal((await t.request('POST', '/studio/prompts/enhance', { token: 'test:enh2', body })).status, 422);
  }
  delete process.env.OPENROUTER_API_KEY;
  const r = await t.request('POST', '/studio/prompts/enhance', { token: 'test:enh2', body: { prompt: 'kedi', tool: 'video_generator' } });
  assert.equal(r.status, 503);
  assert.equal(code(r), 'AI_NOT_CONFIGURED');
});

// ---- detay / kaydet ----

/** Doğrudan satır ekler */
async function addGenerated(user, extra = {}) {
  const id = randomUUID();
  await t.deps.db.run(
    `INSERT INTO generated_media (id, user_id, kind, tool, prompt, style_key, aspect_ratio, token_cost, path_full, path_thumb, variation_paths)
     VALUES (?, ?, 'image', 'image_generator', ?, 'anime', '1:1', 4, ?, ?, ?)`,
    [id, user.id, extra.prompt ?? 'Sisli göl kenarında kulübe', `studio/images/${id}.webp`, `studio/images/${id}-320.webp`,
      JSON.stringify([`studio/images/${id}-v1.webp`])]);
  return id;
}

test('GET /media/:id: sözleşme, varyasyon adresleri; silinmiş / olmayan 404', async () => {
  const user = await userOf('det1');
  const id = await addGenerated(user);
  const r = await t.request('GET', `/media/${id}`, { token: 'test:det1' });
  assert.equal(r.status, 200);
  assertShape(r.body.data, fixture('generated_media.json'));
  assert.equal(r.body.data.variation_urls.length, 1);
  assert.equal(r.body.data.style_label, 'Anime');
  await t.deps.db.run('UPDATE generated_media SET deleted_at = NOW(3) WHERE id = ?', [id]);
  assert.equal((await t.request('GET', `/media/${id}`, { token: 'test:det1' })).status, 404);
  assert.equal((await t.request('GET', `/media/${randomUUID()}`, { token: 'test:det1' })).status, 404);
});

test('sahiplik: başkasının üretilen medyası görünmez / kaydedilemez (404)', async () => {
  const owner = await userOf('gm_owner');
  await userOf('gm_intruder');
  const id = await addGenerated(owner);
  assert.equal((await t.request('GET', `/media/${id}`, { token: 'test:gm_intruder' })).status, 404);
  assert.equal((await t.request('POST', `/media/${id}/save`, { token: 'test:gm_intruder', body: {} })).status, 404);
  const row = await t.deps.db.one('SELECT is_saved FROM generated_media WHERE id = ?', [id]);
  assert.ok(!row.is_saved);
});

test('POST /media/:id/save: kaydeder, idempotent, cevap null', async () => {
  const user = await userOf('sv1');
  const id = await addGenerated(user);
  for (let i = 0; i < 2; i += 1) {
    const r = await t.request('POST', `/media/${id}/save`, { token: 'test:sv1', body: {} });
    assert.equal(r.status, 200);
    assert.equal(r.body.data, null);
  }
  assert.equal((await t.request('GET', `/media/${id}`, { token: 'test:sv1' })).body.data.is_saved, true);
  assert.equal((await t.request('POST', '/media/yok/save', { token: 'test:sv1', body: {} })).status, 404);
  assert.equal((await t.request('POST', `/media/${id}/save`, { token: 'test:sv1', body: { is_saved: 1 } })).status, 422);
});

// ---- iptal ----

test('POST /jobs/:id/cancel: çalışan iş iptal olur, sonuç yazılmaz, token bir kez iade; tekrar çağrı idempotent', async () => {
  process.env.OPENROUTER_API_KEY = 'sk-test';
  const token = 'test:can1';
  const user = await userOf('can1');
  await fund(user);
  let open = () => {};
  const gate = new Promise((ok) => { open = () => ok(undefined); });
  await fakeAi({ gate });
  const r = await t.request('POST', '/studio/images', { token, body: { prompt: 'bir kedi', aspect_ratio: '1:1' } });
  const id = r.body.data.task_id;
  assert.equal(await t.deps.wallet.balance(user), 90);
  const c = await t.request('POST', `/jobs/${id}/cancel`, { token, body: {} });
  assert.equal(c.status, 200);
  assert.equal(c.body.data, null);
  open();
  const job = await waitTask(token, id);
  assert.equal(job.status, 'failed');
  assert.equal(job.error, 'CANCELLED');
  assert.equal(await t.deps.wallet.balance(user), 100);
  assert.equal((await t.deps.db.query('SELECT id FROM generated_media WHERE task_id = ?', [id])).length, 0);
  assert.equal((await t.request('POST', `/jobs/${id}/cancel`, { token, body: {} })).status, 200);
  assert.equal(await t.deps.wallet.balance(user), 100);
});

test('POST /jobs/:id/cancel: bitmiş iş değişmez (iade yok); başkasının işi / olmayan iş 404', async () => {
  process.env.OPENROUTER_API_KEY = 'sk-test';
  const user = await userOf('can2');
  await userOf('can2_other');
  await fund(user);
  await fakeAi();
  const r = await t.request('POST', '/studio/images', { token: 'test:can2', body: { prompt: 'bir kedi', aspect_ratio: '1:1' } });
  const id = r.body.data.task_id;
  assert.equal((await waitTask('test:can2', id)).status, 'done');
  assert.equal((await t.request('POST', `/jobs/${id}/cancel`, { token: 'test:can2', body: {} })).status, 200);
  assert.equal((await waitTask('test:can2', id)).status, 'done');
  assert.equal(await t.deps.wallet.balance(user), 90);
  assert.equal((await t.request('POST', `/jobs/${id}/cancel`, { token: 'test:can2_other', body: {} })).status, 404);
  assert.equal((await t.request('POST', `/jobs/${randomUUID()}/cancel`, { token: 'test:can2', body: {} })).status, 404);
});

// ---- worker / hesap silme / servis API ----

test('studio-orphans: başarısız işin yarım dosyalarını siler, medyası olanı bırakır', async () => {
  const user = await userOf('orph');
  const taskId = randomUUID();
  await t.deps.db.run("INSERT INTO tasks (id, user_id, kind, status, input) VALUES (?, ?, 'studio.image', 'failed', ?)",
    [taskId, user.id, JSON.stringify({ cost: 0 })]);
  await t.deps.storage.put(`studio/images/${taskId}-1080.webp`, Buffer.from('x'), 'image/webp');
  await t.deps.storage.put(`studio/images/${taskId}-320.webp`, Buffer.from('x'), 'image/webp');
  const before = t.deps.storage.files.size;
  await t.deps.studio.cleanupFailed();
  assert.equal(t.deps.storage.files.size, before - 2);
  assert.ok(require('../src/modules/app.generated').jobs.some((j) => j.name === 'studio-orphans'));
});

test('hesap silinince üretilen medyanın dosyaları CDN\'den silinir', async () => {
  const user = await userOf('purge1');
  const id = await addGenerated(user);
  await t.deps.storage.put(`studio/images/${id}.webp`, Buffer.from('x'), 'image/webp');
  await t.deps.storage.put(`studio/images/${id}-v1.webp`, Buffer.from('x'), 'image/webp');
  const before = t.deps.storage.files.size;
  await require('../src/modules/studio/purge').onPurge(user, t.deps);
  assert.equal(t.deps.storage.files.size, before - 2);
});

test('servis API: recent / listByProject / search yalnızca kendi kayıtlarını döner', async () => {
  const a = await userOf('api_a');
  const b = await userOf('api_b');
  await addGenerated(a, { prompt: 'kırmızı ejderha manzarası' });
  await addGenerated(b, { prompt: 'kırmızı ejderha b' });
  const recent = await t.deps.studio.recent(a, 10);
  assert.equal(recent.length, 1);
  assertShape(recent[0], fixture('generated_media.json'));
  assert.equal((await t.deps.studio.search(a, 'ejderha', 10)).length, 1);
  assert.equal((await t.deps.studio.search(a, 'x', 10)).length, 0);
  assert.equal((await t.deps.studio.listByProject(a, randomUUID(), 10)).length, 0);
});

// ---- sohbetten görsel ----

test('sohbet: model görsel işareti verirse bekleyen ekli yanıt döner, iş bitince ek görselle dolar', async () => {
  process.env.OPENROUTER_API_KEY = 'sk-test';
  const token = 'test:chatimg';
  const user = await userOf('chatimg');
  await fund(user);
  await fakeAi({ text: '[[IMAGE]] A cozy cabin by a misty lake, watercolor\nGörseliniz hazırlanıyor.' });
  const c = await t.request('POST', '/chats', { token, body: { model_id: 'gpt-5-4-nano' } });
  assert.equal(c.status, 201, JSON.stringify(c.body));
  const chatId = c.body.data.id;
  const r = await t.request('POST', `/chats/${chatId}/messages`, { token, body: { content: 'göl kenarında kulübe çiz' } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const reply = r.body.data;
  assert.equal(reply.content, 'Görseliniz hazırlanıyor.');
  assert.equal(reply.attachments.length, 1);
  assert.equal(reply.attachments[0].kind, 'image');
  assert.equal(reply.attachments[0].url, '');

  let att = null;
  for (let i = 0; i < 200 && !att?.url; i += 1) {
    const list = await t.request('GET', `/chats/${chatId}/messages`, { token });
    att = list.body.data.items.find((m) => m.id === reply.id).attachments[0];
    if (!att?.url) await new Promise((ok) => setTimeout(ok, 25));
  }
  assert.ok(att?.url?.includes('studio/images/'), 'görsel eki dolmalı');
  assert.ok(att.media_id);
});

test('sohbet: işaretsiz yanıt normal metin olarak kalır', () => {
  const { parseImageRequest } = require('../src/modules/messages/service');
  assert.equal(parseImageRequest('Merhaba'), null);
  assert.equal(parseImageRequest('[[IMAGE]]   '), null);
  assert.deepEqual(parseImageRequest('[[IMAGE]] a cat'), { prompt: 'a cat', caption: 'Görseliniz hazırlanıyor…' });
});

// ---- içerik güvenliği (App Store 1.2) ----

test('moderasyon: yasaklı istem 422 CONTENT_BLOCKED, token harcanmaz, model çağrılmaz, olay yazılır', async () => {
  process.env.OPENROUTER_API_KEY = 'sk-test';
  const user = await userOf('mod1');
  await fund(user);
  const calls = await fakeAi();
  const before = moderationCalls.length;
  const r = await t.request('POST', '/studio/images', { token: 'test:mod1', body: { prompt: 'a naked woman on the beach', aspect_ratio: '1:1' } });
  assert.equal(r.status, 422);
  assert.equal(r.body.code, 'CONTENT_BLOCKED');
  assert.equal(await t.deps.wallet.balance(user), 100);
  assert.equal(calls.length, 0);
  assert.equal(moderationCalls.length, before, 'kalıp listesi sınıflandırıcıdan önce keser');
  const ev = await t.deps.db.one('SELECT stage, source, category FROM moderation_events WHERE user_id = ?', [user.id]);
  assert.deepEqual({ ...ev }, { stage: 'prompt', source: 'blocklist', category: 'sexual' });
});

test('moderasyon: sınıflandırıcı yüklenen fotoğrafı reddederse dönüştürme başlamaz', async () => {
  process.env.OPENROUTER_API_KEY = 'sk-test';
  const user = await userOf('mod2');
  await fund(user);
  const mediaId = await addMedia(user);
  const calls = await fakeAi();
  moderationVerdict = { allowed: false, category: 'real_person_intimate' };
  try {
    const r = await t.request('POST', '/studio/transforms', { token: 'test:mod2', body: { media_id: mediaId, style: 'anime', similarity: 'high' } });
    assert.equal(r.status, 422);
    assert.equal(r.body.code, 'CONTENT_BLOCKED');
    assert.equal(calls.length, 0);
    assert.equal(await t.deps.wallet.balance(user), 100);
  } finally {
    moderationVerdict = { allowed: true, category: 'none' };
  }
});

test('moderasyon: çıktı denetimden geçmezse iş başarısız, medya kaydedilmez, token iade edilir', async () => {
  process.env.OPENROUTER_API_KEY = 'sk-test';
  const token = 'test:mod3';
  const user = await userOf('mod3');
  await fund(user);
  await fakeAi();
  const orig = t.deps.models.moderate;
  t.deps.models.moderate = async (o) => (o.purpose.startsWith('AI-generated output') ? { allowed: false, category: 'sexual' } : { allowed: true, category: 'none' });
  try {
    const r = await t.request('POST', '/studio/images', { token, body: { prompt: 'a beach at sunset', aspect_ratio: '1:1' } });
    assert.equal(r.status, 202);
    const job = await waitTask(token, r.body.data.task_id);
    assert.equal(job.status, 'failed');
    assert.match(job.error, /safety|güvenlik/i);
    assert.equal(await t.deps.wallet.balance(user), 100);
    const n = await t.deps.db.one('SELECT COUNT(*) AS n FROM generated_media WHERE user_id = ?', [user.id]);
    assert.equal(Number(n.n), 0);
  } finally {
    t.deps.models.moderate = orig;
  }
});

test('moderasyon: 24 saatte 3 ihlal → üretim askıya alınır (403 GENERATION_SUSPENDED)', async () => {
  process.env.OPENROUTER_API_KEY = 'sk-test';
  const token = 'test:mod4';
  const user = await userOf('mod4');
  await fund(user);
  await fakeAi();
  for (let i = 0; i < 3; i += 1) {
    const r = await t.request('POST', '/studio/images', { token, body: { prompt: `porn ${i}`, aspect_ratio: '1:1' } });
    assert.equal(r.status, 422);
  }
  const r = await t.request('POST', '/studio/images', { token, body: { prompt: 'a mountain lake', aspect_ratio: '1:1' } });
  assert.equal(r.status, 403);
  assert.equal(r.body.code, 'GENERATION_SUSPENDED');
  assert.equal(await t.deps.wallet.balance(user), 100);
});

test('POST /reports: rapor kaydedilir; geçersiz sebep 422', async () => {
  const user = await userOf('rep1');
  const ok = await t.request('POST', '/reports', { token: 'test:rep1', body: { target_type: 'media', target_id: 'm-123', reason: 'sexual', note: 'uygunsuz' } });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.data.status, 'received');
  const row = await t.deps.db.one('SELECT reporter_id, target_type, status FROM content_reports WHERE id = ?', [ok.body.data.id]);
  assert.deepEqual({ ...row }, { reporter_id: user.id, target_type: 'media', status: 'open' });
  const bad = await t.request('POST', '/reports', { token: 'test:rep1', body: { target_type: 'media', target_id: 'm-1', reason: 'nope' } });
  assert.equal(bad.status, 422);
});

test('GET /s/:token/report: sebep seçilince paylaşım bağlantısı kapanır', async () => {
  const user = await userOf('rep2');
  const chatId = randomUUID();
  const shareToken = 'AbCdEfGhIjKlMnOpQrStUv';
  await t.deps.db.run('INSERT INTO chats (id, user_id, title, model_id, share_token) VALUES (?, ?, ?, ?, ?)',
    [chatId, user.id, 'Paylaşılan', 'gpt-5-4-nano', shareToken]);
  const choose = await fetch(`${t.base}/s/${shareToken}/report`);
  assert.equal(choose.status, 200);
  assert.match(await choose.text(), /reason=sexual/);
  const done = await fetch(`${t.base}/s/${shareToken}/report?reason=sexual`);
  assert.equal(done.status, 200);
  const chat = await t.deps.db.one('SELECT share_token FROM chats WHERE id = ?', [chatId]);
  assert.equal(chat.share_token, null);
  const rep = await t.deps.db.one("SELECT status FROM content_reports WHERE target_type = 'share' AND target_id = ?", [shareToken]);
  assert.equal(rep.status, 'actioned');
  assert.equal((await fetch(`${t.base}/s/${shareToken}`)).status, 404);
});
