'use strict';

// Mesajlar: sözleşme (mock alanları), kimlik, doğrulama, sahiplik, iş kuralları (sahte OpenRouter), performans.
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

const OK_REPLY = (text = 'Merhaba dünya', annotations) => ({ choices: [{ message: { content: text, ...(annotations ? { annotations } : {}) } }] });
/** Sahte OpenRouter: istekleri `calls` listesine yazar, sırayla `steps` cevaplarını verir */
function fakeFetch(steps) {
  const calls = [];
  const f = async (url, init) => {
    calls.push({ url, body: init?.body ? JSON.parse(init.body) : null });
    const s = steps[Math.min(calls.length - 1, steps.length - 1)];
    if (s instanceof Error) throw s;
    return { ok: (s.status ?? 200) < 400, status: s.status ?? 200, json: async () => s.json };
  };
  return { f, calls };
}
/** @param {any[]} steps */
const useAi = (steps) => {
  process.env.OPENROUTER_API_KEY = 'sk-test';
  t.deps.aiRetryMs = 1;
  const h = fakeFetch(steps);
  t.deps.aiFetch = h.f;
  return h.calls;
};
after(() => {
  delete t.deps.aiFetch;
  delete t.deps.aiRetryMs;
});

const MODEL = 'gpt-5-4-nano';
const tok = (who) => ({ token: `test:${who}` });
const userId = async (uid) => (await t.deps.db.one('SELECT id FROM users WHERE firebase_uid = ?', [uid])).id;
/** Yeni kullanıcı + sohbet → sohbet kimliği */
async function newChat(who, body = { model_id: MODEL }) {
  const r = await t.request('POST', '/chats', { ...tok(who), body });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.data.id;
}
const send = (who, chatId, body, headers) => t.request('POST', `/chats/${chatId}/messages`, { ...tok(who), body, headers });
/** Toplam token bakiyesi (cüzdan satırı tembel yaratılır → servis üzerinden) */
const balance = async (uid) => t.deps.wallet.balance(await t.deps.db.one('SELECT * FROM users WHERE firebase_uid = ?', [uid]));
/** Ücretsiz hak kullanımı (free_usage) */
const usage = async (uid, kind) => Number((await t.deps.db.one(
  'SELECT COUNT(*) AS n FROM free_usage f JOIN users u ON u.id = f.user_id WHERE u.firebase_uid = ? AND f.kind = ?', [uid, kind])).n);
const chatRow = (id) => t.deps.db.one('SELECT title, message_count, last_message_preview FROM chats WHERE id = ?', [id]);
const countMsgs = async (chatId) => Number((await t.deps.db.one('SELECT COUNT(*) AS n FROM chat_messages WHERE chat_id = ?', [chatId])).n);
/** Dosya kaydı (görsel / belge / ses) — yükleme akışına girmeden */
async function addFile(uid, { kind, name, mime, text = null }) {
  const id = randomUUID();
  await t.deps.db.run(
    `INSERT INTO user_files (id, user_id, kind, name, mime_type, size_bytes, path, extracted_text, text_done) VALUES (?, ?, ?, ?, ?, 10, ?, ?, 1)`,
    [id, await userId(uid), kind, name, mime, `files/test/${id}`, text]);
  return id;
}

test('GET /chats/:id/messages kimlik ister', async () => {
  assert.equal((await t.request('GET', '/chats/x1/messages')).status, 401);
});

test('POST /chats/:id/messages kimlik ister', async () => {
  assert.equal((await t.request('POST', '/chats/x1/messages')).status, 401);
});

test('POST /chats/:id/messages/:messageId/regenerate kimlik ister', async () => {
  assert.equal((await t.request('POST', '/chats/x1/messages/x1/regenerate')).status, 401);
});

test('POST /chats/:id/messages/:messageId/transform kimlik ister', async () => {
  assert.equal((await t.request('POST', '/chats/x1/messages/x1/transform')).status, 401);
});

test('PATCH /chats/:id/messages/:messageId/feedback kimlik ister', async () => {
  assert.equal((await t.request('PATCH', '/chats/x1/messages/x1/feedback')).status, 401);
});

test('POST /chats/export kimlik ister', async () => {
  assert.equal((await t.request('POST', '/chats/export')).status, 401);
});

test('sözleşme: yanıt üret (201) + liste + chat mock alanlarını taşır', async () => {
  useAi([{ json: OK_REPLY() }]);
  const chatId = await newChat('shape');
  const r = await send('shape', chatId, { content: '  Selam, nasılsın?  ' });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assertShape(r.body.data, fixture('chat_reply.json'));
  assert.equal(r.body.data.role, 'assistant');
  assert.equal(r.body.data.content, 'Merhaba dünya');
  assert.equal(r.body.data.model_id, MODEL);
  assert.equal(r.body.data.model_name, 'GPT-5.4 nano');
  assert.equal(r.body.data.client_id, null);
  assert.deepEqual(r.body.data.attachments, []);
  const list = await t.request('GET', `/chats/${chatId}/messages`, tok('shape'));
  assert.equal(list.status, 200);
  assertShape(list.body.data, fixture('chat_messages.json'));
  assertShape(list.body.data.chat, fixture('chat.json'));
  assert.deepEqual(list.body.data.items.map((m) => m.role), ['user', 'assistant']);
  assert.equal(list.body.data.items[0].content, 'Selam, nasılsın?');
  assert.equal(list.body.data.next_cursor, null);
  assert.equal(list.body.data.chat.message_count, 2);
});

test('yanıt üret: başlık, önizleme, sayaç, ücretsizde mesaj hakkı (token değil), bağlam ve sistem istemi', async () => {
  const calls = useAi([{ json: OK_REPLY('Birinci') }, { json: OK_REPLY('İkinci') }]);
  const chatId = await newChat('flow');
  const before = await balance('flow');
  const first = (await send('flow', chatId, { content: 'x'.repeat(100), tools: { response_language: 'de', memory: true, bilinmeyen: 5 } })).body.data;
  assert.equal(await balance('flow'), before);
  const used = await t.deps.db.one("SELECT ref_id FROM free_usage WHERE kind = 'message' AND user_id = ?", [await userId('flow')]);
  assert.equal(used.ref_id, first.id);
  assert.deepEqual(await chatRow(chatId), { title: 'x'.repeat(60), message_count: 2, last_message_preview: 'Birinci' });
  assert.match(calls[0].body.messages[0].content, /"de"/);
  assert.match(calls[0].body.messages[0].content, /earlier in this conversation/);
  assert.ok(!calls[0].body.messages[0].content.includes('bilinmeyen'));
  assert.equal(calls[0].body.model, 'openai/gpt-5-nano');
  await send('flow', chatId, { content: 'ikinci soru' });
  assert.deepEqual(calls[1].body.messages.slice(1).map((m) => [m.role, m.content]),
    [['user', 'x'.repeat(100)], ['assistant', 'Birinci'], ['user', 'ikinci soru']]);
  assert.equal((await chatRow(chatId)).title, 'x'.repeat(60)); // başlık yalnızca ilk mesajla
  assert.equal((await chatRow(chatId)).message_count, 4);
});

test('web araması: eklenti açılır, source_label = ilk kaynağın alan adı', async () => {
  const calls = useAi([{ json: OK_REPLY('Haber', [{ type: 'url_citation', url_citation: { title: 'T', url: 'https://www.example.com/a' } }]) }]);
  const chatId = await newChat('web');
  const r = await send('web', chatId, { content: 'son haberler', web_search: true });
  assert.deepEqual(calls[0].body.plugins, [{ id: 'web' }]);
  assert.equal(r.body.data.web_search, true);
  assert.equal(r.body.data.source_label, 'example.com');
});

test('dış çağrı hata verirse hiçbir şey yazılmaz, harcama iade edilir; Idempotency-Key ile yeniden deneme çalışır', async () => {
  useAi([{ status: 500, json: {} }, { status: 500, json: {} }, { json: OK_REPLY('Tamam') }]); // geçit 1 kez tekrar dener
  const chatId = await newChat('fail');
  const before = await balance('fail');
  const bad = await send('fail', chatId, { content: 'merhaba' }, { 'Idempotency-Key': 'k-1' });
  assert.equal(bad.status, 502);
  assert.equal(bad.body.code, 'AI_UPSTREAM_ERROR');
  assert.equal(await countMsgs(chatId), 0);
  assert.equal((await chatRow(chatId)).message_count, 0);
  assert.equal(await balance('fail'), before);
  assert.equal(await usage('fail', 'message'), 0); // başarısız mesaj hak yemez
  const again = await send('fail', chatId, { content: 'merhaba' }, { 'Idempotency-Key': 'k-1' });
  assert.equal(again.status, 201);
  assert.equal(await countMsgs(chatId), 2);
});

test('anahtar yok → 503 AI_NOT_CONFIGURED ve ücret düşmez; 429 → 503 AI_BUSY', async () => {
  const chatId = await newChat('nokey');
  delete process.env.OPENROUTER_API_KEY;
  const before = await balance('nokey');
  const r = await send('nokey', chatId, { content: 'x' });
  assert.equal(r.status, 503);
  assert.equal(r.body.code, 'AI_NOT_CONFIGURED');
  assert.equal(await balance('nokey'), before);
  useAi([{ status: 429, json: {} }]);
  const busy = await send('nokey', chatId, { content: 'x' });
  assert.equal(busy.body.code, 'AI_BUSY');
  assert.equal(await balance('nokey'), before);
});

test('ücretsiz: günlük 15 mesajdan sonra 402 FREE_LIMIT_REACHED, hiçbir şey yazılmaz; ertesi gün yenilenir; satın alınmış token kullanılmaz', async () => {
  useAi([{ json: OK_REPLY() }, { json: OK_REPLY() }]);
  const chatId = await newChat('poor');
  const uid = await userId('poor');
  await balance('poor');
  await t.deps.db.run('UPDATE token_wallets SET purchased_balance = 100 WHERE user_id = ?', [uid]);
  await t.seedRows('free_usage', 14, () => ({ user_id: uid, kind: 'message', ref_id: 'x' }));
  assert.equal((await send('poor', chatId, { content: 'on beşinci' })).status, 201);
  const r = await send('poor', chatId, { content: 'x' });
  assert.equal(r.status, 402);
  assert.equal(r.body.code, 'FREE_LIMIT_REACHED');
  assert.equal(await countMsgs(chatId), 2);
  assert.equal(await balance('poor'), 110); // 10 günlük + 100 satın alınmış: hiçbiri harcanmadı
  await t.deps.db.run('UPDATE free_usage SET created_at = created_at - INTERVAL 1 DAY WHERE user_id = ?', [uid]);
  assert.equal((await send('poor', chatId, { content: 'yeni gün' })).status, 201);
});

test('ücretsiz: sohbete günde 2 fotoğraf; üçüncüsü 402, mesaj da yazılmaz; Pro sınırsız', async () => {
  useAi([{ json: OK_REPLY() }, { json: OK_REPLY() }, { json: OK_REPLY() }]);
  const chatId = await newChat('photo');
  const uid = await userId('photo');
  const [a, b, c] = [await addFile('photo', { kind: 'image', name: 'p.webp', mime: 'image/webp' }), await addFile('photo', { kind: 'image', name: 'p.webp', mime: 'image/webp' }), await addFile('photo', { kind: 'image', name: 'p.webp', mime: 'image/webp' })];
  assert.equal((await send('photo', chatId, { content: 'iki foto', attachments: [{ media_id: a }, { media_id: b }] })).status, 201);
  assert.equal(await usage('photo', 'photo'), 2);
  const over = await send('photo', chatId, { content: 'bir daha', attachments: [{ media_id: c }] });
  assert.equal(over.status, 402);
  assert.equal(over.body.code, 'FREE_LIMIT_REACHED');
  assert.equal(await usage('photo', 'message'), 1); // reddedilen istek mesaj hakkı da yemez
  assert.equal(await countMsgs(chatId), 2);
  await t.deps.db.run("INSERT INTO entitlements (user_id, entitlement, product_id, store, expires_at) VALUES (?, 'premium', 'x', 'APP_STORE', ?)", [uid, new Date(Date.now() + 90 * 86_400_000)]);
  assert.equal((await send('photo', chatId, { content: 'Pro', attachments: [{ media_id: c }] })).status, 201);
  assert.equal(await usage('photo', 'photo'), 2);
});

test('sesli sohbet yalnız Pro: ücretsize kind=voice sohbet açılamaz, var olan sesli sohbete mesaj 403', async () => {
  useAi([{ json: OK_REPLY() }, { json: OK_REPLY() }]);
  const r = await t.request('POST', '/chats', { ...tok('voice'), body: { model_id: MODEL, kind: 'voice' } });
  assert.equal(r.status, 403);
  assert.equal(r.body.code, 'PREMIUM_REQUIRED');
  const uid = await userId('voice');
  await t.deps.db.run("INSERT INTO entitlements (user_id, entitlement, product_id, store, expires_at) VALUES (?, 'premium', 'x', 'APP_STORE', ?)", [uid, new Date(Date.now() + 90 * 86_400_000)]);
  const chatId = await newChat('voice', { model_id: MODEL, kind: 'voice' });
  assert.equal((await send('voice', chatId, { content: 'merhaba' })).status, 201);
  await t.deps.db.run('DELETE FROM entitlements WHERE user_id = ?', [uid]); // Pro bitti
  const after = await send('voice', chatId, { content: 'hâlâ?' });
  assert.equal(after.status, 403);
  assert.equal(after.body.code, 'PREMIUM_REQUIRED');
});

test('Pro: hızlı model 0 token, günde 100 mesajdan sonra 429 DAILY_LIMIT; diğer modeller token_cost kadar harcar', async () => {
  useAi([{ json: OK_REPLY() }, { json: OK_REPLY() }, { json: OK_REPLY() }]);
  const chatId = await newChat('pro');
  const uid = await userId('pro');
  await t.deps.db.run("INSERT INTO entitlements (user_id, entitlement) VALUES (?, 'premium')", [uid]);
  const start = await balance('pro');
  assert.equal((await send('pro', chatId, { content: 'x' })).status, 201);
  assert.equal(await balance('pro'), start); // hızlı model: token yok
  await t.seedRows('token_ledger', 99, () => ({ user_id: uid, delta: 0, reason: 'chat_message', ref_id: null }));
  const limited = await send('pro', chatId, { content: 'x' });
  assert.equal(limited.status, 429);
  assert.equal(limited.body.code, 'DAILY_LIMIT');
  // Sınır yalnız hızlı modellerde: GPT-5 (4 token) ve Opus (6 token) devam eder, bakiyeden düşer
  await t.deps.db.run("UPDATE chats SET model_id = 'gpt-5-6' WHERE id = ?", [chatId]);
  assert.equal((await send('pro', chatId, { content: 'x' })).status, 201);
  assert.equal(await balance('pro'), start - 4);
  await t.deps.db.run("UPDATE chats SET model_id = 'claude-opus-5-5' WHERE id = ?", [chatId]);
  assert.equal((await send('pro', chatId, { content: 'x' })).status, 201);
  assert.equal(await balance('pro'), start - 10);
  // Bakiye biterse 402 INSUFFICIENT_TOKENS ve mesaj yazılmaz
  await t.deps.db.run('UPDATE token_wallets SET free_balance = 0, plan_balance = 0, purchased_balance = 5 WHERE user_id = ?', [uid]);
  const poor = await send('pro', chatId, { content: 'x' });
  assert.equal(poor.status, 402);
  assert.equal(poor.body.code, 'INSUFFICIENT_TOKENS');
});

test('premium model + ücretsiz kullanıcı → 403 PREMIUM_REQUIRED', async () => {
  useAi([{ json: OK_REPLY() }]);
  const chatId = await newChat('prem');
  await t.deps.db.run("UPDATE chats SET model_id = 'gpt-6-astra' WHERE id = ?", [chatId]);
  const r = await send('prem', chatId, { content: 'x' });
  assert.equal(r.status, 403);
  assert.equal(r.body.code, 'PREMIUM_REQUIRED');
});

test('ekler: görsel vision girdisi olur, belge metni isteme eklenir, vision olmayan modelde 422 MODEL_NO_VISION', async () => {
  const calls = useAi([{ json: OK_REPLY() }]);
  const chatId = await newChat('att');
  await t.request('GET', '/chats', tok('att'));
  const img = await addFile('att', { kind: 'image', name: 'a.webp', mime: 'image/webp' });
  const doc = await addFile('att', { kind: 'text', name: 'not.txt', mime: 'text/plain', text: 'GIZLI-METIN' });
  const r = await send('att', chatId, { content: 'incele', attachments: [{ media_id: img }, { media_id: doc }] });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const last = calls[0].body.messages.at(-1).content;
  assert.match(last[0].text, /incele[\s\S]*GIZLI-METIN/);
  assert.equal(last[1].type, 'image_url');
  const list = (await t.request('GET', `/chats/${chatId}/messages`, tok('att'))).body.data.items;
  assert.deepEqual(list[0].attachments.map((a) => a.id), [img, doc]);
  assert.equal(list[0].content, 'incele'); // saklanan içerik yalnızca kullanıcının yazdığı
  assertShape(list[0].attachments[0], { id: 'x', name: 'x', kind: 'x', size_bytes: 1, url: 'x', mime_type: 'x' });
  await t.deps.db.run("UPDATE chats SET model_id = 'deepseek-v4-1-flash' WHERE id = ?", [chatId]);
  const before = await balance('att');
  const no = await send('att', chatId, { content: 'incele', attachments: [{ media_id: img }] });
  assert.equal(no.status, 422);
  assert.equal(no.body.code, 'MODEL_NO_VISION');
  assert.equal(await balance('att'), before);
});

test('ses eki: transkript isteme eklenir', async () => {
  const calls = useAi([{ json: OK_REPLY('konuşma çözüldü') }, { json: OK_REPLY('yanıt') }]);
  const chatId = await newChat('aud');
  const id = await addFile('aud', { kind: 'audio', name: 'a.m4a', mime: 'audio/mp4' });
  t.deps.storage.files?.set(`${t.deps.storage.prefix}/files/test/${id}`, Buffer.from('abc'));
  const r = await send('aud', chatId, { content: 'özetle', attachments: [{ media_id: id }] });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(calls[0].body.messages[0].content[1].type, 'input_audio'); // transkripsiyon çağrısı
  assert.match(calls[1].body.messages.at(-1).content, /özetle[\s\S]*konuşma çözüldü/);
});

test('asistan sohbeti: talimat ve bilgi dosyası sistem istemine girer', async () => {
  const calls = useAi([{ json: OK_REPLY() }]);
  const chatId = await newChat('asst');
  const uid = await userId('asst');
  const aid = randomUUID();
  await t.deps.db.run("INSERT INTO assistants (id, user_id, name, description, category, instructions, starters) VALUES (?, ?, 'A', 'd', 'work', 'Sen bir şefsin.', '[]')", [aid, uid]);
  const fid = await addFile('asst', { kind: 'text', name: 'tarif.txt', mime: 'text/plain', text: 'TARIF-ICERIGI' });
  await t.deps.db.run('INSERT INTO assistant_files (assistant_id, file_id) VALUES (?, ?)', [aid, fid]);
  await t.deps.db.run('UPDATE chats SET assistant_id = ?, kind = ? WHERE id = ?', [aid, 'assistant', chatId]);
  await send('asst', chatId, { content: 'ne pişirelim' });
  const system = calls[0].body.messages[0].content;
  assert.match(system, /Sen bir şefsin\./);
  assert.match(system, /TARIF-ICERIGI/);
});

test('doğrulama: boş içerik, uzun içerik, izinsiz alan, 6 ek → 422; ek sahipliği → 404', async () => {
  useAi([{ json: OK_REPLY() }]);
  const chatId = await newChat('val');
  for (const body of [{}, { content: '   ' }, { content: 'x'.repeat(8001) }, { content: 'x', user_id: 'baska' },
    { content: 'x', attachments: Array.from({ length: 6 }, () => ({ media_id: 'a' })) }, { content: 'x', web_search: 'evet' },
    { content: 'x', tools: Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`k${i}`, true])) }]) {
    assert.equal((await send('val', chatId, body)).status, 422, JSON.stringify(body).slice(0, 60));
  }
  assert.equal((await send('val', chatId, { content: 'x', attachments: [{ media_id: randomUUID() }] })).status, 404);
  assert.equal((await t.request('GET', `/chats/${chatId}/messages?limit=101`, tok('val'))).status, 422);
  assert.equal(await countMsgs(chatId), 0);
});

test('sayfalama: son 50 mesaj artan sırada, imleç geriye; sayfalar birleşince sıra bozulmaz', async () => {
  const chatId = await newChat('page');
  const uid = await userId('page');
  const base = Date.now() - 10_000_000;
  await t.seedRows('chat_messages', 120, (i) => ({ id: randomUUID(), chat_id: chatId, user_id: uid, role: i % 2 ? 'assistant' : 'user',
    content: `m${i}`, created_at: new Date(base + i * 1000) }));
  const p1 = (await t.request('GET', `/chats/${chatId}/messages`, tok('page'))).body.data;
  assert.equal(p1.items.length, 50);
  assert.equal(p1.items[49].content, 'm119');
  assert.equal(p1.items[0].content, 'm70');
  assert.ok(p1.next_cursor);
  const p2 = (await t.request('GET', `/chats/${chatId}/messages?limit=100&cursor=${encodeURIComponent(p1.next_cursor)}`, tok('page'))).body.data;
  assert.equal(p2.items.length, 70);
  assert.equal(p2.items[0].content, 'm0');
  assert.equal(p2.items[69].content, 'm69');
  assert.equal(p2.next_cursor, null);
});

test('yeniden üret: aynı id, created_at korunur, içerik / model değişir, feedback sıfırlanır; mesaj hakkı düşer, hata → yalnız o hak iade', async () => {
  const calls = useAi([{ json: OK_REPLY('İlk') }, { json: OK_REPLY('Yeni cevap') }, { status: 500, json: {} }, { status: 500, json: {} }]);
  const chatId = await newChat('regen');
  const first = (await send('regen', chatId, { content: 'soru' })).body.data;
  await t.request('PATCH', `/chats/${chatId}/messages/${first.id}/feedback`, { ...tok('regen'), body: { feedback: 'liked' } });
  await t.deps.db.run("UPDATE chats SET model_id = 'deepseek-v4-1-flash' WHERE id = ?", [chatId]);
  const before = await balance('regen');
  const r = await t.request('POST', `/chats/${chatId}/messages/${first.id}/regenerate`, tok('regen'));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assertShape(r.body.data, fixture('chat_reply.json'));
  assert.equal(r.body.data.id, first.id);
  assert.equal(r.body.data.content, 'Yeni cevap');
  assert.equal(r.body.data.model_id, 'deepseek-v4-1-flash');
  assert.equal(r.body.data.feedback, 'none');
  assert.equal(r.body.data.created_at, first.created_at);
  assert.equal(await balance('regen'), before);
  assert.equal(await usage('regen', 'message'), 2);
  assert.deepEqual(calls[1].body.messages.slice(1).map((m) => m.role), ['user']); // yalnızca o mesajdan öncesi
  assert.equal((await chatRow(chatId)).last_message_preview, 'Yeni cevap');
  assert.equal(await countMsgs(chatId), 2);
  const bad = await t.request('POST', `/chats/${chatId}/messages/${first.id}/regenerate`, tok('regen'));
  assert.equal(bad.status, 502);
  assert.equal(await usage('regen', 'message'), 2); // önceki mesaj ve yeniden üretimin hakları geri verilmez
  assert.equal((await t.request('GET', `/chats/${chatId}/messages`, tok('regen'))).body.data.items[1].content, 'Yeni cevap');
});

test('yeniden üret: kullanıcı mesajı / olmayan mesaj → 404', async () => {
  useAi([{ json: OK_REPLY() }]);
  const chatId = await newChat('regen2');
  await send('regen2', chatId, { content: 'soru' });
  const user = await t.deps.db.one("SELECT id FROM chat_messages WHERE chat_id = ? AND role = 'user'", [chatId]);
  for (const id of [user.id, randomUUID()]) {
    assert.equal((await t.request('POST', `/chats/${chatId}/messages/${id}/regenerate`, tok('regen2'))).status, 404);
  }
});

test('dönüştür: yeni assistant mesajı (201), reply_to_id kaynak, sayaç +1; changeTone kabul edilir', async () => {
  const calls = useAi([{ json: OK_REPLY('Kaynak') }, { json: OK_REPLY('Kısa') }, { json: OK_REPLY('Samimi') }, { json: OK_REPLY('Çeviri') }]);
  const chatId = await newChat('tr');
  const src = (await send('tr', chatId, { content: 'uzun bir metin' })).body.data;
  const url = `/chats/${chatId}/messages/${src.id}/transform`;
  const before = await balance('tr');
  const r = await t.request('POST', url, { ...tok('tr'), body: { action: 'shorten' } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assertShape(r.body.data, fixture('chat_reply.json'));
  assert.notEqual(r.body.data.id, src.id);
  assert.equal(r.body.data.content, 'Kısa');
  assert.equal(r.body.data.role, 'assistant');
  assert.equal((await t.deps.db.one('SELECT reply_to_id FROM chat_messages WHERE id = ?', [r.body.data.id])).reply_to_id, src.id);
  assert.equal(await balance('tr'), before);
  assert.equal(await usage('tr', 'message'), 2);
  assert.equal((await chatRow(chatId)).message_count, 3);
  assert.equal(calls[1].body.messages.at(-1).content, 'Kaynak');
  const tone = await t.request('POST', url, { ...tok('tr'), body: { action: 'changeTone', tone: 'friendly' } });
  assert.equal(tone.status, 201);
  assert.match(calls[2].body.messages[0].content, /warm and friendly/);
  const tr = await t.request('POST', url, { ...tok('tr'), body: { action: 'translate', language: 'en-US' } });
  assert.equal(tr.status, 201);
  assert.match(calls[3].body.messages[0].content, /"en-US"/);
});

test('dönüştür: translate dil, change_tone ton ister; geçersiz eylem / izinsiz alan → 422; hata → iade', async () => {
  useAi([{ json: OK_REPLY('Kaynak') }, { status: 500, json: {} }, { status: 500, json: {} }]);
  const chatId = await newChat('tr2');
  const src = (await send('tr2', chatId, { content: 'metin' })).body.data;
  const url = `/chats/${chatId}/messages/${src.id}/transform`;
  for (const body of [{ action: 'translate' }, { action: 'change_tone' }, { action: 'yok' }, { action: 'improve', x: 1 },
    { action: 'translate', language: 'en; DROP' }, { action: 'change_tone', tone: 'komik' }]) {
    assert.equal((await t.request('POST', url, { ...tok('tr2'), body })).status, 422, JSON.stringify(body));
  }
  const before = await balance('tr2');
  const bad = await t.request('POST', url, { ...tok('tr2'), body: { action: 'improve' } });
  assert.equal(bad.status, 502);
  assert.equal(await balance('tr2'), before);
  assert.equal(await countMsgs(chatId), 2);
});

test('geri bildirim: assistant mesajı null döner ve kalıcıdır; kullanıcı mesajı → 422 NOT_ASSISTANT_MESSAGE; geçersiz değer → 422', async () => {
  useAi([{ json: OK_REPLY() }]);
  const chatId = await newChat('fb');
  const reply = (await send('fb', chatId, { content: 'soru' })).body.data;
  const url = (id) => `/chats/${chatId}/messages/${id}/feedback`;
  const ok = await t.request('PATCH', url(reply.id), { ...tok('fb'), body: { feedback: 'disliked' } });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.data, null);
  assert.equal((await t.request('GET', `/chats/${chatId}/messages`, tok('fb'))).body.data.items[1].feedback, 'disliked');
  const user = await t.deps.db.one("SELECT id FROM chat_messages WHERE chat_id = ? AND role = 'user'", [chatId]);
  const no = await t.request('PATCH', url(user.id), { ...tok('fb'), body: { feedback: 'liked' } });
  assert.equal(no.status, 422);
  assert.equal(no.body.code, 'NOT_ASSISTANT_MESSAGE');
  assert.equal((await t.request('PATCH', url(reply.id), { ...tok('fb'), body: { feedback: 'harika' } })).status, 422);
  assert.equal((await t.request('PATCH', url(randomUUID()), { ...tok('fb'), body: { feedback: 'none' } })).status, 404);
});

test('sahiplik: başkasının sohbetinin mesajları görünmez / yazılamaz / değiştirilemez (404)', async () => {
  useAi([{ json: OK_REPLY() }]);
  const chatId = await newChat('owner');
  const reply = (await t.request('POST', `/chats/${chatId}/messages`, { token: 'test:owner', body: { content: 'gizli' } })).body.data;
  await t.request('GET', '/chats', tok('intruder'));
  const before = await balance('intruder');
  const m = `/chats/${chatId}/messages`;
  for (const [method, url, body] of /** @type {[string, string, any?][]} */ ([['GET', m], ['POST', m, { content: 'x' }], ['POST', `${m}/${reply.id}/regenerate`], ['POST', `${m}/${reply.id}/transform`, { action: 'improve' }],
    ['PATCH', `${m}/${reply.id}/feedback`, { feedback: 'liked' }]])) {
    assert.equal((await t.request(method, url, { token: 'test:intruder', body })).status, 404, `${method} ${url}`);
  }
  // kendi sohbetinin yoluna başkasının mesaj kimliği
  const own = await newChat('intruder');
  assert.equal((await t.request('PATCH', `/chats/${own}/messages/${reply.id}/feedback`, { ...tok('intruder'), body: { feedback: 'liked' } })).status, 404);
  assert.equal(await balance('intruder'), before);
  assert.equal(await countMsgs(chatId), 2);
  assert.equal((await t.deps.db.one('SELECT feedback FROM chat_messages WHERE id = ?', [reply.id])).feedback, 'none');
});

test('silinmiş sohbet: mesajlar 404', async () => {
  useAi([{ json: OK_REPLY() }]);
  const chatId = await newChat('del');
  await send('del', chatId, { content: 'x' });
  await t.request('DELETE', `/chats/${chatId}`, tok('del'));
  assert.equal((await t.request('GET', `/chats/${chatId}/messages`, tok('del'))).status, 404);
});

test('appendExchange / transcript: diğer modüller için servis API', async () => {
  const chatId = await newChat('api');
  const user = await t.deps.db.one("SELECT * FROM users WHERE firebase_uid = 'api'");
  const chat = { id: chatId };
  const reply = await t.deps.messages.appendExchange(user, chat, {
    userContent: 'web sohbeti', reply: { content: 'özet', modelId: MODEL, modelName: 'GPT-5.6', sourceLabel: 'example.com' }, tokenCost: 1,
  });
  assertShape(reply, fixture('chat_reply.json'));
  assert.equal(reply.source_label, 'example.com');
  assert.deepEqual(await chatRow(chatId), { title: 'web sohbeti', message_count: 2, last_message_preview: 'özet' });
  const tr = await t.deps.messages.transcript(user, chatId, 10);
  assert.deepEqual(tr.map((m) => [m.role, m.content]), [['user', 'web sohbeti'], ['assistant', 'özet']]);
});

test('dışa aktarma: tüm sohbetler + mesajlar JSON dosyası olur (FileItem); silinenler yok; başkasınınki yok', async () => {
  useAi([{ json: OK_REPLY('A1') }, { json: OK_REPLY('B1') }, { json: OK_REPLY('Z1') }]);
  const a = await newChat('exp');
  const b = await newChat('exp');
  const gone = await newChat('exp');
  await newChat('other');
  await send('exp', a, { content: 'a-soru' });
  await send('exp', b, { content: 'b-soru' });
  await send('exp', gone, { content: 'silinecek' });
  await t.request('DELETE', `/chats/${gone}`, tok('exp'));
  const r = await t.request('POST', '/chats/export', tok('exp'));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assertShape(r.body.data, fixture('chats_export.json'));
  assert.match(r.body.data.name, /^getchaty-chats-\d{8}\.json$/);
  assert.equal(r.body.data.mime_type, 'application/json');
  assert.equal(r.body.data.kind, 'other');
  const stored = t.deps.storage.files;
  const key = [...stored.keys()].find((k) => k.includes(r.body.data.id));
  const json = JSON.parse(stored.get(key).toString('utf8'));
  assert.equal(r.body.data.size_bytes, stored.get(key).length);
  assert.deepEqual(json.chats.map((c) => c.id).sort(), [a, b].sort());
  const ca = json.chats.find((c) => c.id === a);
  assert.deepEqual(ca.messages.map((m) => [m.role, m.content]), [['user', 'a-soru'], ['assistant', 'A1']]);
  assert.ok(!JSON.stringify(json).includes('silinecek'));
});

test('dışa aktarma: 20 000 mesajı aşarsa 413 EXPORT_TOO_LARGE', async () => {
  const chatId = await newChat('big');
  const uid = await userId('big');
  await t.seedRows('chat_messages', 20_001, (i) => ({ id: randomUUID(), chat_id: chatId, user_id: uid, role: 'user', content: 'm', created_at: new Date(Date.now() - i * 1000) }));
  const r = await t.request('POST', '/chats/export', tok('big'));
  assert.equal(r.status, 413);
  assert.equal(r.body.code, 'EXPORT_TOO_LARGE');
});

test('performans: mesaj listesi (2000+ satır, başka kullanıcıların da)', async () => {
  const chatId = await newChat('perf');
  const other = await newChat('perf-other');
  const uid = await userId('perf');
  const oid = await userId('perf-other');
  const mk = (cid, u) => (i) => ({ id: randomUUID(), chat_id: cid, user_id: u, role: i % 2 ? 'assistant' : 'user',
    content: `Mesaj ${i} ${'metin '.repeat(20)}`, created_at: new Date(Date.now() - i * 1000) });
  await t.seedRows('chat_messages', 2000, mk(chatId, uid));
  await t.seedRows('chat_messages', 2000, mk(other, oid));
  const p = await t.perf('GET', `/chats/${chatId}/messages?limit=50`, tok('perf'));
  assert.ok(p.p95 <= 120, `p95 ${p.p95}`);
  assert.ok(p.maxQueries <= 5, `${p.maxQueries} sorgu`);
  assert.ok(p.bytes <= 60_000, `${p.bytes} bayt`);
});

test('mesaj gövdesi: yalnız ek (sesli mesaj) geçerli, tamamen boş mesaj reddedilir', () => {
  const { CreateChatsMessagesBody } = require('../src/modules/messages/schemas');
  assert.equal(CreateChatsMessagesBody.safeParse({ content: '', attachments: [{ media_id: 'a1' }] }).success, true);
  assert.equal(CreateChatsMessagesBody.safeParse({ content: '   ', attachments: [] }).success, false);
  assert.equal(CreateChatsMessagesBody.safeParse({ content: 'merhaba' }).success, true);
});
