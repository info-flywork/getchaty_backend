'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { test, before, after } = require('node:test');
const { setup } = require('./helpers');
const { parseYoutubeId, transcriptText, buildContext, splitChunks } = require('../src/modules/studio_docs/service');

/** @type {Awaited<ReturnType<typeof setup>>} */
let t;
before(async () => {
  process.env.OPENROUTER_API_KEY = 'sk-test';
  t = await setup({ config: { MEDIA_DRIVER: 'memory' } });
  t.deps.aiRetryMs = 1;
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
  await t.request('GET', '/studio/youtube/preview?url=x', { token: `test:${uid}` });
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

const balanceOf = (user) => t.deps.wallet.balance(user);

/** Kullanıcının dosyası (metni çıkarılmış) */
async function addFile(user, { kind = 'text', name = 'not.txt', text = 'Merhaba dünya. '.repeat(10), pages = null } = {}) {
  const id = randomUUID();
  await t.deps.db.run(
    `INSERT INTO user_files (id, user_id, kind, name, mime_type, size_bytes, page_count, path, extracted_text, text_done)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    [id, user.id, kind, name, 'text/plain', text.length, pages, `files/${id}.bin`, text]);
  return id;
}

/** Kullanıcının yüklediği görsel (media) */
async function addImage(user) {
  const id = randomUUID();
  await t.deps.db.run(
    'INSERT INTO media (id, user_id, kind, path_full, path_thumb, width, height, blurhash, bytes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [id, user.id, 'images', `images/${id}-1080.webp`, `images/${id}-320.webp`, 10, 10, 'L00000fQfQfQ', 100]);
  return id;
}

const reply = (json, status = 200) => ({ ok: status < 400, status, json: async () => json });

/** OpenRouter sahtesi (aiFetch); `failWith` → hata kodu @param {{ failWith?: number, text?: string }} [o] */
function fakeAi({ failWith, text = 'yapay zekâ yanıtı' } = {}) {
  const calls = [];
  t.deps.aiFetch = async (url, init) => {
    calls.push(JSON.parse(init.body));
    if (failWith) return reply({}, failWith);
    return reply({ choices: [{ message: { content: text } }] });
  };
  return calls;
}

/** YouTube izleme sayfası HTML'i */
function watchPage({ status = 'OK', tracks = null, title = 'Bütçe yapma' } = {}) {
  const player = {
    playabilityStatus: { status },
    videoDetails: { title, author: 'Para Rehberi', lengthSeconds: '768' },
    ...(tracks ? { captions: { playerCaptionsTracklistRenderer: { captionTracks: tracks } } } : {}),
  };
  return `<html><script>var ytInitialPlayerResponse = ${JSON.stringify(player)};var meta = {};</script></html>`;
}

/** safeFetch sahtesi: adrese göre cevap @param {(url: string) => any} route */
function fakeFetch(route) {
  const calls = [];
  t.deps.safeFetch = async (url, o) => {
    calls.push({ url, o });
    const r = route(url);
    if (r instanceof Error) throw r;
    return { status: 200, contentType: 'text/html; charset=utf-8', url, ...r, body: Buffer.from(r.body ?? '') };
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
const VID = 'dQw4w9WgXcQ';
const YT_URL = `https://www.youtube.com/watch?v=${VID}`;
const ARTICLE = `<html><head><title>Kapadokya — Vikipedi</title></head><body><article><h1>Kapadokya</h1>${
  '<p>Peribacaları volkanik tüflerin rüzgâr ve yağmurla aşınmasıyla oluşmuştur. Bölge turizm açısından önemlidir.</p>'.repeat(6)
}</article></body></html>`;

// ---- kimlik ----

test('tüm uçlar kimlik ister', async () => {
  for (const [m, u] of [['POST', '/studio/file-analyses'], ['POST', '/studio/file-translations'], ['GET', '/studio/youtube/preview'],
    ['POST', '/studio/youtube-summaries'], ['POST', '/studio/web-pages'], ['POST', '/studio/web-pages/x1/ask']]) {
    assert.equal((await t.request(m, u)).status, 401, `${m} ${u}`);
  }
});

// ---- dosya analizi ----

test('POST /studio/file-analyses: 202 + sözleşme; iş biter, sohbet + 2 mesaj yazılır, 15 token düşer', async () => {
  const token = 'test:fa1';
  const user = await userOf('fa1');
  await fund(user);
  const calls = fakeAi({ text: 'Belge özeti' });
  const fid = await addFile(user, { name: 'rapor.txt', text: 'Gelir artışı yüzde on.' });
  const r = await t.request('POST', '/studio/file-analyses', { token, body: { media_id: fid, question: 'Özetle' } });
  assert.equal(r.status, 202);
  assertShape(r.body.data, fixture('studio_job_file_analysis.json'));
  assert.equal(r.body.data.tool, 'file_analysis');
  assert.equal(r.body.data.token_cost, 15);
  assert.equal(r.body.data.prompt, 'Özetle');
  assert.equal(r.body.data.eta_s, 25);
  const job = await waitTask(token, r.body.data.task_id);
  assert.equal(job.status, 'done', job.error);
  const chat = await t.deps.db.one('SELECT kind, title, message_count FROM chats WHERE id = ?', [job.result.chat_id]);
  assert.deepEqual([chat.kind, chat.title, chat.message_count], ['file', 'rapor.txt', 2]);
  const msgs = await t.deps.db.query('SELECT role, content, attachments FROM chat_messages WHERE chat_id = ? ORDER BY created_at', [job.result.chat_id]);
  assert.deepEqual(msgs.map((m) => m.role), ['user', 'assistant']);
  assert.equal(msgs[1].content, 'Belge özeti');
  assert.equal(msgs[0].attachments[0].id, fid);
  assert.match(JSON.stringify(calls[0]), /Gelir artışı yüzde on/);
  assert.equal(await balanceOf(user), 85);
});

test('POST /studio/file-analyses: görsel kimliği kabul edilir (vision)', async () => {
  const token = 'test:fa2';
  const user = await userOf('fa2');
  await fund(user);
  const calls = fakeAi();
  const mid = await addImage(user);
  const r = await t.request('POST', '/studio/file-analyses', { token, body: { media_id: mid, question: 'Ne görüyorsun?' } });
  assert.equal(r.status, 202);
  const job = await waitTask(token, r.body.data.task_id);
  assert.equal(job.status, 'done', job.error);
  assert.ok(JSON.stringify(calls[0]).includes('image_url'));
});

test('POST /studio/file-analyses: doğrulama 422, bilinmeyen alan 422', async () => {
  const token = 'test:fa3';
  const user = await userOf('fa3');
  const fid = await addFile(user);
  for (const body of [{}, { media_id: fid }, { media_id: 'x', question: 'a' }, { media_id: fid, question: '' },
    { media_id: fid, question: 'x'.repeat(2001) }, { media_id: fid, question: 'a', user_id: 'başkası' }]) {
    assert.equal((await t.request('POST', '/studio/file-analyses', { token, body })).status, 422, JSON.stringify(body).slice(0, 60));
  }
});

test('POST /studio/file-analyses: sahiplik (A → B 404), okunamayan dosya 422 (token düşmez), bakiye yoksa 402', async () => {
  const owner = await userOf('fa4a');
  const intruder = await userOf('fa4b');
  await fund(intruder);
  fakeAi();
  const fid = await addFile(owner);
  const r = await t.request('POST', '/studio/file-analyses', { token: 'test:fa4b', body: { media_id: fid, question: 'a' } });
  assert.equal(r.status, 404);
  assert.equal(code(r), 'FILE_NOT_FOUND');
  assert.equal(await balanceOf(intruder), 100);

  const empty = await addFile(intruder, { text: '   ' });
  const u = await t.request('POST', '/studio/file-analyses', { token: 'test:fa4b', body: { media_id: empty, question: 'a' } });
  assert.equal(u.status, 422);
  assert.equal(code(u), 'FILE_UNREADABLE');
  assert.equal(await balanceOf(intruder), 100);

  await fund(intruder, 0);
  const ok = await addFile(intruder);
  const p = await t.request('POST', '/studio/file-analyses', { token: 'test:fa4b', body: { media_id: ok, question: 'a' } });
  assert.equal(p.status, 402);
  assert.equal(code(p), 'INSUFFICIENT_TOKENS');
});

test('POST /studio/file-analyses: yapay zekâ hatasında iş başarısız olur, token iade edilir', async () => {
  const token = 'test:fa5';
  const user = await userOf('fa5');
  await fund(user);
  fakeAi({ failWith: 500 });
  const fid = await addFile(user);
  const r = await t.request('POST', '/studio/file-analyses', { token, body: { media_id: fid, question: 'a' } });
  assert.equal(r.status, 202);
  assert.equal(await balanceOf(user), 85);
  const job = await waitTask(token, r.body.data.task_id);
  assert.equal(job.status, 'failed');
  assert.equal(await balanceOf(user), 100);
});

test('POST /studio/file-analyses: anahtar yoksa 503 AI_NOT_CONFIGURED, token düşmez', async () => {
  const user = await userOf('fa6');
  await fund(user);
  const fid = await addFile(user);
  const key = process.env.OPENROUTER_API_KEY;
  delete process.env.OPENROUTER_API_KEY;
  try {
    const r = await t.request('POST', '/studio/file-analyses', { token: 'test:fa6', body: { media_id: fid, question: 'a' } });
    assert.equal(r.status, 503);
    assert.equal(code(r), 'AI_NOT_CONFIGURED');
    assert.equal(await balanceOf(user), 100);
  } finally {
    process.env.OPENROUTER_API_KEY = key;
  }
});

// ---- dosya çevirisi ----

test('POST /studio/file-translations: 202 + sözleşme; parça parça çevrilir, DOCX üretilir, yanıtta çeviri eki var', async () => {
  const token = 'test:ft1';
  const user = await userOf('ft1');
  await fund(user);
  const calls = fakeAi({ text: 'Traduction' });
  const text = Array.from({ length: 8 }, (_, i) => `Satır ${i} ${'a'.repeat(1900)}`).join('\n');
  const fid = await addFile(user, { kind: 'word', name: 'urun-katalogu.docx', text, pages: 4 });
  const r = await t.request('POST', '/studio/file-translations', { token, body: { media_id: fid, source: 'auto', target: 'fr', tone: 'formal' } });
  assert.equal(r.status, 202);
  assertShape(r.body.data, fixture('studio_job_file_translation.json'));
  assert.equal(r.body.data.tool, 'file_translation');
  assert.equal(r.body.data.token_cost, 10);
  assert.equal(r.body.data.prompt, 'urun-katalogu.docx');
  const job = await waitTask(token, r.body.data.task_id);
  assert.equal(job.status, 'done', job.error);
  assert.ok(calls.length >= 3, `${calls.length} parça`);
  assert.ok(calls.every((c) => JSON.stringify(c).includes('French')));
  const file = await t.deps.db.one('SELECT name, mime_type, source FROM user_files WHERE id = ?', [job.result.file_id]);
  assert.equal(file.name, 'urun-katalogu.fr.docx');
  assert.match(file.mime_type, /wordprocessingml/);
  assert.equal(file.source, 'translation');
  const msgs = await t.deps.db.query('SELECT role, attachments FROM chat_messages WHERE chat_id = ? ORDER BY created_at', [job.result.chat_id]);
  assert.equal(msgs[0].attachments[0].id, fid);
  assert.equal(msgs[1].attachments[0].id, job.result.file_id);
  assert.equal(await balanceOf(user), 90);
});

test('POST /studio/file-translations: txt girdisi TXT çıktı verir; sayfa başına maliyet; sınırlar 413', async () => {
  const token = 'test:ft2';
  const user = await userOf('ft2');
  await fund(user);
  fakeAi({ text: 'Translated' });
  const txt = await addFile(user, { name: 'not.md', text: 'Merhaba dünya '.repeat(20) });
  const r = await t.request('POST', '/studio/file-translations', { token, body: { media_id: txt, source: 'tr', target: 'en', tone: 'natural' } });
  assert.equal(r.status, 202);
  const job = await waitTask(token, r.body.data.task_id);
  assert.equal(job.status, 'done', job.error);
  assert.equal((await t.deps.db.one('SELECT name FROM user_files WHERE id = ?', [job.result.file_id])).name, 'not.en.txt');

  const mid = await addFile(user, { kind: 'pdf', name: 'a.pdf', pages: 45 });
  const cost = await t.request('POST', '/studio/file-translations', { token, body: { media_id: mid, source: 'tr', target: 'en', tone: 'natural' } });
  assert.equal(cost.body.data.token_cost, 30);

  const pages = await addFile(user, { kind: 'pdf', name: 'b.pdf', pages: 101 });
  const tooLong = await t.request('POST', '/studio/file-translations', { token, body: { media_id: pages, source: 'tr', target: 'en', tone: 'natural' } });
  assert.equal(tooLong.status, 413);
  assert.equal(code(tooLong), 'FILE_TOO_LONG');
  const chars = await addFile(user, { name: 'c.txt', text: 'x'.repeat(200_001) });
  const tooMany = await t.request('POST', '/studio/file-translations', { token, body: { media_id: chars, source: 'tr', target: 'en', tone: 'natural' } });
  assert.equal(tooMany.status, 413);
});

test('POST /studio/file-translations: doğrulama, aynı dil, sahiplik', async () => {
  const token = 'test:ft3';
  const user = await userOf('ft3');
  await userOf('ft3b');
  await fund(user);
  fakeAi();
  const fid = await addFile(user);
  const ok = { media_id: fid, source: 'tr', target: 'en', tone: 'formal' };
  for (const body of [{}, { ...ok, tone: 'x' }, { ...ok, target: 'english' }, { ...ok, target: 'auto' }, { ...ok, source: 'en' }, { ...ok, extra: 1 }]) {
    assert.equal((await t.request('POST', '/studio/file-translations', { token, body })).status, 422, JSON.stringify(body).slice(0, 80));
  }
  const r = await t.request('POST', '/studio/file-translations', { token: 'test:ft3b', body: ok });
  assert.equal(r.status, 404);
  assert.equal(code(r), 'FILE_NOT_FOUND');
  assert.equal(await balanceOf(user), 100);
});

// ---- YouTube önizleme ----

test('GET /studio/youtube/preview: sözleşme, kimlik biçimleri, sunucu önbelleği', async () => {
  const token = 'test:yp1';
  const calls = fakeFetch(() => ({ body: watchPage() }));
  const r = await t.request('GET', `/studio/youtube/preview?url=${encodeURIComponent(YT_URL)}`, { token });
  assert.equal(r.status, 200);
  assertShape(r.body.data, fixture('studio_youtube_preview.json'));
  assert.deepEqual(r.body.data, {
    url: `https://youtube.com/watch?v=${VID}`, title: 'Bütçe yapma', channel: 'Para Rehberi', duration_sec: 768,
    thumb_url: `https://i.ytimg.com/vi/${VID}/hqdefault.jpg`,
  });
  assert.equal(calls[0].url, YT_URL);
  assert.deepEqual(calls[0].o.allowHosts, ['www.youtube.com', 'youtube.com']);
  // aynı video başka biçimde → önbellekten, dışarı istek yok
  for (const u of [`https://youtu.be/${VID}`, `https://youtube.com/shorts/${VID}`, `m.youtube.com/watch?v=${VID}&t=5`]) {
    assert.equal((await t.request('GET', `/studio/youtube/preview?url=${encodeURIComponent(u)}`, { token })).status, 200, u);
  }
  assert.equal(calls.length, 1);
});

test('GET /studio/youtube/preview: geçersiz adres 422, gizli video 404, YouTube hatası 502', async () => {
  const token = 'test:yp2';
  t.deps.cache.clear();
  fakeFetch(() => ({ body: watchPage({ status: 'LOGIN_REQUIRED' }) }));
  for (const u of ['', 'https://example.com/watch?v=dQw4w9WgXcQ', 'https://youtube.com/watch?v=kisa', 'https://youtube.com/', 'ftp://youtube.com/watch?v=dQw4w9WgXcQ']) {
    const r = await t.request('GET', `/studio/youtube/preview?url=${encodeURIComponent(u)}`, { token });
    assert.equal(r.status, 422, u);
    if (u) assert.equal(code(r), 'INVALID_YOUTUBE_URL', u);
  }
  assert.equal((await t.request('GET', `/studio/youtube/preview?url=${'x'.repeat(301)}`, { token })).status, 422);
  const hidden = await t.request('GET', `/studio/youtube/preview?url=${encodeURIComponent(YT_URL)}`, { token });
  assert.equal(hidden.status, 404);
  assert.equal(code(hidden), 'VIDEO_NOT_FOUND');
  const other = 'aaaaaaaaaaa';
  fakeFetch(() => new Error('ağ'));
  const down = await t.request('GET', `/studio/youtube/preview?url=${encodeURIComponent(`https://youtu.be/${other}`)}`, { token });
  assert.equal(down.status, 502);
  assert.equal(code(down), 'YOUTUBE_UNAVAILABLE');
});

test('GET /studio/youtube/preview: web sayfası engellenince mobil istemci, o da yoksa oEmbed kullanılır', async () => {
  const token = 'test:yp3';
  t.deps.cache.clear();
  // web sayfası "bot" doğrulaması istiyor; mobil istemci çalışıyor
  fakeFetch(() => ({ body: watchPage({ status: 'LOGIN_REQUIRED' }) }));
  t.deps.youtubeApi = { player: async () => ({ playabilityStatus: { status: 'OK' }, videoDetails: { title: 'Mobil başlık', author: 'Kanal', lengthSeconds: '60' } }) };
  try {
    const a = await t.request('GET', `/studio/youtube/preview?url=${encodeURIComponent(YT_URL)}`, { token });
    assert.equal(a.status, 200);
    assert.deepEqual([a.body.data.title, a.body.data.channel, a.body.data.duration_sec], ['Mobil başlık', 'Kanal', 60]);

    // web sayfasına hiç ulaşılamıyor, mobil istemci de yok → oEmbed
    t.deps.cache.clear();
    t.deps.youtubeApi = { player: async () => null };
    fakeFetch((url) => (url.includes('/oembed?') ? { status: 200, body: JSON.stringify({ title: 'oEmbed başlık', author_name: 'Kanal 2' }) } : new Error('ağ')));
    const b = await t.request('GET', `/studio/youtube/preview?url=${encodeURIComponent(YT_URL)}`, { token });
    assert.equal(b.status, 200);
    assert.deepEqual([b.body.data.title, b.body.data.channel, b.body.data.duration_sec], ['oEmbed başlık', 'Kanal 2', 0]);

    // oEmbed "yok" derse 404
    t.deps.cache.clear();
    fakeFetch((url) => (url.includes('/oembed?') ? { status: 404, body: 'Not Found' } : new Error('ağ')));
    const c = await t.request('GET', `/studio/youtube/preview?url=${encodeURIComponent(YT_URL)}`, { token });
    assert.equal(c.status, 404);
    assert.equal(code(c), 'VIDEO_NOT_FOUND');
  } finally {
    t.deps.youtubeApi = undefined;
    t.deps.cache.clear();
  }
});

test('POST /studio/youtube-summaries: sunucu YouTube\'a ulaşamasa da telefonun altyazısı + başlığıyla özet çıkar', async () => {
  const token = 'test:ys4';
  const user = await userOf('ys4');
  await fund(user);
  t.deps.cache.clear();
  const ai = fakeAi({ text: 'özet' });
  fakeFetch(() => new Error('ağ'));
  const r = await t.request('POST', '/studio/youtube-summaries', {
    token, body: { url: YT_URL, type: 'short', language: 'app', transcript: 'Telefondaki altyazı', transcript_lang: 'en', title: 'Telefondaki başlık' },
  });
  assert.equal(r.status, 202, JSON.stringify(r.body));
  assert.equal(r.body.data.prompt, 'Telefondaki başlık');
  const job = await waitTask(token, r.body.data.task_id);
  assert.equal(job.status, 'done', job.error);
  assert.match(ai[0].messages.at(-1).content, /Telefondaki altyazı/);
  // başlık yoksa eskisi gibi 502
  const noTitle = await t.request('POST', '/studio/youtube-summaries', {
    token, body: { url: YT_URL, type: 'short', language: 'app', transcript: 'Telefondaki altyazı' },
  });
  assert.equal(noTitle.status, 502);
  assert.equal(code(noTitle), 'YOUTUBE_UNAVAILABLE');
});

// ---- YouTube özet ----

const TRACKS = [
  { baseUrl: 'https://www.youtube.com/api/timedtext?v=x&lang=en&kind=asr', languageCode: 'en', kind: 'asr' },
  { baseUrl: 'https://www.youtube.com/api/timedtext?v=x&lang=tr', languageCode: 'tr' },
];
const TIMEDTEXT = '<?xml version="1.0"?><transcript><text start="0" dur="2">Merhaba &amp;#39;dostlar&amp;#39;</text><text start="2" dur="2">bütçe yapalım</text></transcript>';

test('POST /studio/youtube-summaries: 202 + sözleşme; altyazıdan özet, sohbet youtube türünde, 10 token', async () => {
  const token = 'test:ys1';
  const user = await userOf('ys1');
  await fund(user);
  const ai = fakeAi({ text: '• madde bir' });
  const fetches = fakeFetch((url) => (url.includes('timedtext') ? { body: TIMEDTEXT } : { body: watchPage({ tracks: TRACKS }) }));
  const r = await t.request('POST', '/studio/youtube-summaries', { token, body: { url: YT_URL, type: 'bullets', language: 'app' } });
  assert.equal(r.status, 202);
  assertShape(r.body.data, fixture('studio_job_youtube.json'));
  assert.equal(r.body.data.tool, 'youtube_summary');
  assert.equal(r.body.data.token_cost, 10);
  assert.equal(r.body.data.prompt, 'Bütçe yapma');
  const job = await waitTask(token, r.body.data.task_id);
  assert.equal(job.status, 'done', job.error);
  const chat = await t.deps.db.one('SELECT kind, title, source_url, message_count FROM chats WHERE id = ?', [job.result.chat_id]);
  assert.deepEqual([chat.kind, chat.title, chat.source_url, chat.message_count], ['youtube', 'Bütçe yapma', `https://youtube.com/watch?v=${VID}`, 2]);
  // elle yazılmış (tr) altyazı seçilir; varlık kodları çözülür
  assert.ok(fetches.some((f) => f.url.includes('lang=tr')));
  assert.match(ai[0].messages.at(-1).content, /Merhaba 'dostlar' bütçe yapalım/);
  assert.match(ai[0].messages[0].content, /bullet points/);
  assert.equal(await balanceOf(user), 90);
});

test('POST /studio/youtube-summaries: telefonun gönderdiği altyazı kullanılır (YouTube altyazı adresine gidilmez)', async () => {
  const token = 'test:ys3';
  const user = await userOf('ys3');
  await fund(user);
  const ai = fakeAi({ text: 'kısa özet' });
  const fetches = fakeFetch(() => ({ body: watchPage() }));
  const r = await t.request('POST', '/studio/youtube-summaries', {
    token, body: { url: YT_URL, type: 'short', language: 'video', transcript: 'Telefondan gelen altyazı metni', transcript_lang: 'tr' },
  });
  assert.equal(r.status, 202);
  const job = await waitTask(token, r.body.data.task_id);
  assert.equal(job.status, 'done', job.error);
  assert.match(ai[0].messages.at(-1).content, /Telefondan gelen altyazı metni/);
  assert.match(ai[0].messages[0].content, /ISO code "tr"/);
  assert.ok(!fetches.some((f) => f.url.includes('timedtext')));
});

test('POST /studio/youtube-summaries: altyazı yoksa iş NO_TRANSCRIPT ile başarısız, token iade; doğrulama 422', async () => {
  const token = 'test:ys2';
  const user = await userOf('ys2');
  await fund(user);
  fakeAi();
  fakeFetch(() => ({ body: watchPage() }));
  const r = await t.request('POST', '/studio/youtube-summaries', { token, body: { url: YT_URL, type: 'short', language: 'video' } });
  assert.equal(r.status, 202);
  const job = await waitTask(token, r.body.data.task_id);
  assert.equal(job.status, 'failed');
  assert.match(job.error, /altyazı/i);
  assert.equal(await balanceOf(user), 100);

  for (const body of [{}, { url: YT_URL, type: 'long', language: 'app' }, { url: YT_URL, type: 'short', language: 'xyz' },
    { url: YT_URL, type: 'short', language: 'app', x: 1 }]) {
    assert.equal((await t.request('POST', '/studio/youtube-summaries', { token, body })).status, 422);
  }
  const bad = await t.request('POST', '/studio/youtube-summaries', { token, body: { url: 'https://example.com', type: 'short', language: 'app' } });
  assert.equal(code(bad), 'INVALID_YOUTUBE_URL');
  const poorUser = await userOf('ys2p');
  await fund(poorUser, 0);
  const poor = await t.request('POST', '/studio/youtube-summaries', { token: 'test:ys2p', body: { url: YT_URL, type: 'short', language: 'tr' } });
  assert.equal(poor.status, 402);
});

// ---- web sayfası ----

test('POST /studio/web-pages: 201 + sözleşme; sayfa metni + web sohbeti yazılır, adres şemasız gösterilir', async () => {
  const token = 'test:wp1';
  const user = await userOf('wp1');
  const calls = fakeFetch(() => ({ body: ARTICLE }));
  const r = await t.request('POST', '/studio/web-pages', { token, body: { url: 'tr.wikipedia.org/wiki/Kapadokya' } });
  assert.equal(r.status, 201);
  assertShape(r.body.data, fixture('studio_web_page.json'));
  assert.equal(r.body.data.url, 'tr.wikipedia.org/wiki/Kapadokya');
  assert.equal(r.body.data.title, 'Kapadokya — Vikipedi');
  assert.ok(r.body.data.word_count > 50);
  assert.equal(calls[0].url, 'https://tr.wikipedia.org/wiki/Kapadokya');
  assert.equal(calls[0].o.maxBytes, 5 * 1024 * 1024);
  const row = await t.deps.db.one('SELECT user_id, chat_id, content FROM web_pages WHERE id = ?', [r.body.data.id]);
  assert.equal(row.user_id, user.id);
  assert.match(row.content, /Peribacaları/);
  const chat = await t.deps.db.one('SELECT kind, source_url, title FROM chats WHERE id = ?', [r.body.data.chat_id]);
  assert.deepEqual([chat.kind, chat.source_url], ['web', 'https://tr.wikipedia.org/wiki/Kapadokya']);
  assert.equal(row.chat_id, r.body.data.chat_id);
});

test('POST /studio/web-pages: aşırı iç içe etiketli sayfa sunucuyu kilitlemeden 422 döner; olağan derinlik okunur', async () => {
  const token = 'test:wp3';
  await userOf('wp3');
  const nest = (n) => `${'<div>'.repeat(n)}<p>${'Uzun bir paragraf metni. '.repeat(20)}</p>${'</div>'.repeat(n)}`;
  for (const body of [`<html><body>${nest(3000)}</body></html>`, `<p>a</p>${nest(3000)}`]) {
    fakeFetch(() => ({ body }));
    const t0 = Date.now();
    assert.equal(code(await t.request('POST', '/studio/web-pages', { token, body: { url: 'https://example.com/' } })), 'PAGE_UNREADABLE');
    assert.ok(Date.now() - t0 < 2000);
  }
  fakeFetch(() => ({ body: `<html><body>${nest(60)}</body></html>` }));
  assert.equal((await t.request('POST', '/studio/web-pages', { token, body: { url: 'https://example.com/' } })).status, 201);
});

test('POST /studio/web-pages: düz metin kabul; html dışı / kısa içerik 422 PAGE_UNREADABLE; geçersiz adres 422 INVALID_URL', async () => {
  const token = 'test:wp2';
  fakeFetch(() => ({ contentType: 'text/plain', body: 'Düz metin sayfası. '.repeat(10) }));
  const plain = await t.request('POST', '/studio/web-pages', { token, body: { url: 'https://example.com/a.txt' } });
  assert.equal(plain.status, 201);
  assert.equal(plain.body.data.title, 'example.com');

  fakeFetch(() => ({ contentType: 'image/png', body: 'x' }));
  const img = await t.request('POST', '/studio/web-pages', { token, body: { url: 'https://example.com/a.png' } });
  assert.equal(img.status, 422);
  assert.equal(code(img), 'PAGE_UNREADABLE');
  fakeFetch(() => ({ body: '<html><body>boş</body></html>' }));
  assert.equal(code(await t.request('POST', '/studio/web-pages', { token, body: { url: 'https://example.com/' } })), 'PAGE_UNREADABLE');
  fakeFetch(() => ({ status: 404, body: 'yok' }));
  assert.equal(code(await t.request('POST', '/studio/web-pages', { token, body: { url: 'https://example.com/' } })), 'PAGE_UNREADABLE');
  fakeFetch(() => new Error('ağ'));
  assert.equal(code(await t.request('POST', '/studio/web-pages', { token, body: { url: 'https://example.com/' } })), 'PAGE_UNREADABLE');

  const token2 = 'test:wp2b';
  for (const url of ['not a url', 'localhost', 'ftp://example.com/x', `https://example.com/${'a'.repeat(1000)}`]) {
    const r = await t.request('POST', '/studio/web-pages', { token: token2, body: { url } });
    assert.equal(r.status, 422, url.slice(0, 40));
  }
  const token3 = 'test:wp2c';
  assert.equal(code(await t.request('POST', '/studio/web-pages', { token: token3, body: { url: 'not a url' } })), 'INVALID_URL');
  assert.equal((await t.request('POST', '/studio/web-pages', { token: token3, body: {} })).status, 422);
  assert.equal((await t.request('POST', '/studio/web-pages', { token: token3, body: { url: 'https://example.com', user_id: 'x' } })).status, 422);
});

test('POST /studio/web-pages: iç ağ adresi gerçek safeFetch ile engellenir (SSRF)', async () => {
  t.deps.safeFetch = undefined;
  const r = await t.request('POST', '/studio/web-pages', { token: 'test:wp3', body: { url: 'https://127.0.0.1/admin' } });
  assert.equal(r.status, 422);
  assert.equal(code(r), 'INVALID_URL');
});

/** Sayfa açar, { id, chat_id } döner */
async function openPage(uid) {
  fakeFetch(() => ({ body: ARTICLE }));
  const r = await t.request('POST', '/studio/web-pages', { token: `test:${uid}`, body: { url: 'https://tr.wikipedia.org/wiki/Kapadokya' } });
  assert.equal(r.status, 201);
  return r.body.data;
}

test('POST /studio/web-pages/:id/ask: 201 ChatMessage, kaynak etiketi, mesajlar sohbete yazılır; ücretsizde mesaj hakkı düşer', async () => {
  const token = 'test:wa1';
  const user = await userOf('wa1');
  const page = await openPage('wa1');
  const calls = fakeAi({ text: 'Peribacaları aşınmayla oluşmuş.' });
  const r = await t.request('POST', `/studio/web-pages/${page.id}/ask`, { token, body: { question: 'Peribacaları nasıl oluştu?' } });
  assert.equal(r.status, 201);
  assertShape(r.body.data, fixture('studio_web_page_ask.json'));
  assert.equal(r.body.data.role, 'assistant');
  assert.equal(r.body.data.chat_id, page.chat_id);
  assert.equal(r.body.data.web_search, true);
  assert.equal(r.body.data.source_label, 'Kaynak: Kapadokya — Vikipedi');
  assert.equal(r.body.data.content, 'Peribacaları aşınmayla oluşmuş.');
  assert.match(calls[0].messages[0].content, /Peribacaları volkanik/);
  assert.equal((await t.deps.db.one("SELECT COUNT(*) AS n FROM free_usage WHERE user_id = ? AND kind = 'message'", [user.id])).n, 1);
  // ikinci soru: önceki mesajlar bağlama girer
  const calls2 = fakeAi({ text: 'Evet.' });
  assert.equal((await t.request('POST', `/studio/web-pages/${page.id}/ask`, { token, body: { question: 'Peki turizm?' } })).status, 201);
  assert.equal(calls2[0].messages.length, 4); // sistem + önceki çift + yeni soru
  assert.equal((await t.deps.db.one('SELECT message_count FROM chats WHERE id = ?', [page.chat_id])).message_count, 4);
});

test('POST /studio/web-pages/:id/ask: sahiplik (A → B 404), doğrulama 422, mesaj hakkı bitince 402', async () => {
  const user = await userOf('wa2a');
  await userOf('wa2b');
  const page = await openPage('wa2a');
  fakeAi();
  const r = await t.request('POST', `/studio/web-pages/${page.id}/ask`, { token: 'test:wa2b', body: { question: 'merhaba' } });
  assert.equal(r.status, 404);
  assert.equal((await t.request('POST', `/studio/web-pages/${randomUUID()}/ask`, { token: 'test:wa2a', body: { question: 'a' } })).status, 404);
  for (const body of [{}, { question: '' }, { question: 'x'.repeat(2001) }, { question: 'a', chat_id: 'x' }]) {
    assert.equal((await t.request('POST', `/studio/web-pages/${page.id}/ask`, { token: 'test:wa2a', body })).status, 422);
  }
  await t.seedRows('free_usage', 20, () => ({ user_id: user.id, kind: 'message', ref_id: 'x' }));
  const poor = await t.request('POST', `/studio/web-pages/${page.id}/ask`, { token: 'test:wa2a', body: { question: 'a' } });
  assert.equal(poor.status, 402);
  assert.equal(code(poor), 'FREE_LIMIT_REACHED');
});

test('POST /studio/web-pages/:id/ask: yapay zekâ hatası 502, token iade, mesaj yazılmaz', async () => {
  const token = 'test:wa3';
  const user = await userOf('wa3');
  await fund(user);
  const page = await openPage('wa3');
  fakeAi({ failWith: 500 });
  const r = await t.request('POST', `/studio/web-pages/${page.id}/ask`, { token, body: { question: 'a b c' } });
  assert.equal(r.status, 502);
  assert.equal(code(r), 'AI_UPSTREAM_ERROR');
  assert.equal(await balanceOf(user), 100);
  assert.equal((await t.deps.db.one('SELECT message_count FROM chats WHERE id = ?', [page.chat_id])).message_count, 0);
});

// ---- saf yardımcılar ----

test('yardımcılar: YouTube kimliği, altyazı XML, uzun sayfada ilgili bölümler önce, parçalama', () => {
  assert.equal(parseYoutubeId(`youtu.be/${VID}?t=3`), VID);
  assert.equal(parseYoutubeId(`https://www.youtube.com/shorts/${VID}`), VID);
  assert.throws(() => parseYoutubeId('https://youtube.com/watch?v=abc'), (/** @type {any} */ e) => e.code === 'INVALID_YOUTUBE_URL');
  assert.equal(transcriptText('<transcript><p t="0"><s>Bir</s><s> iki</s></p><text>&lt;üç&gt;</text></transcript>'), 'Bir iki <üç>');
  // kaçışlı biçim etiketleri ve sıfır genişlikli boşluklar temizlenir
  assert.equal(
    transcriptText('<transcript><text>\u200B&lt;font color=&quot;#00BCE7&quot;&gt;&lt;b&gt;\u200B Merhaba \u200B&lt;/b&gt;&lt;/font&gt;</text></transcript>'),
    'Merhaba',
  );

  const filler = Array.from({ length: 80 }, (_, i) => `Alakasız paragraf ${i}. ${'lorem '.repeat(150)}`);
  const hit = 'Peribacası jeolojisi: tüf aşınması burada anlatılır.';
  const content = [...filler, hit].join('\n\n');
  const ctx = buildContext(content, 'peribacası jeolojisi nedir');
  assert.ok(ctx.length <= 60_000);
  assert.ok(ctx.startsWith(hit) || ctx.includes(hit));
  assert.equal(buildContext('kısa', 'x'), 'kısa');

  const chunks = splitChunks(`${'a'.repeat(7000)}\nkısa satır`);
  assert.ok(chunks.every((c) => c.length <= 6000));
  assert.equal(chunks.join('').replace(/\n/g, '').length, 7000 + 'kısa satır'.length);
});
