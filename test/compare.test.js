'use strict';

// Model karşılaştırma: sözleşme (mock alanları), kimlik, doğrulama, sahiplik, iş kuralları (sahte yapay zekâ).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test, before, after } = require('node:test');
const { setup } = require('./helpers');

/** @type {Awaited<ReturnType<typeof setup>>} */
let t;
/** @type {any} */
let realChat;
/** Sahte yapay zekâ: model id → cevap ya da hata; çağrılan model kimlikleri `asked` içinde */
let behavior = /** @type {Record<string, string | Error>} */ ({});
const asked = /** @type {string[]} */ ([]);
before(async () => {
  t = await setup();
  // Karşılaştırma mantığı testleri: M'deki modeller ücretsiz katmana açık ve 0 token (fiyat kuralları wallet testlerinde)
  await t.deps.db.run('UPDATE ai_models SET requires_premium = 0, token_cost = 0 WHERE id IN (?, ?, ?, ?, ?)', M);
  realChat = t.deps.models.chat;
  t.deps.models.chat = async ({ model }) => {
    asked.push(model.id);
    const b = behavior[model.id] ?? `Yanıt: ${model.id}`;
    if (b instanceof Error) throw b;
    return { content: b, sources: [] };
  };
});
after(async () => {
  t.deps.models.chat = realChat;
  await t.close();
});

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

const tok = (who) => ({ token: `test:${who}` });
const M = ['gpt-5-6', 'claude-haiku-5-5', 'gemini-3-6-flash', 'gpt-5-4-nano', 'deepseek-v4-1-flash'];
const compare = (who, body) => t.request('POST', '/compare', { ...tok(who), body });
const balance = async (uid) => t.deps.wallet.balance(await t.deps.db.one('SELECT * FROM users WHERE firebase_uid = ?', [uid]));
/** Ücretsiz hak kullanımı (free_usage) */
const usage = async (uid, kind) => Number((await t.deps.db.one(
  'SELECT COUNT(*) AS n FROM free_usage f JOIN users u ON u.id = f.user_id WHERE u.firebase_uid = ? AND f.kind = ?', [uid, kind])).n);
const answers = (id) => t.deps.db.query('SELECT model_id, is_selected, feedback, position FROM comparison_answers WHERE comparison_id = ? ORDER BY position', [id]);

test('uçlar kimlik ister', async () => {
  assert.equal((await t.request('POST', '/compare')).status, 401);
  assert.equal((await t.request('POST', '/compare/x1/answers')).status, 401);
  assert.equal((await t.request('POST', '/compare/x1/continue')).status, 401);
  assert.equal((await t.request('PATCH', '/compare/x1/answers/x1/feedback')).status, 401);
});

test('POST /compare sözleşmeye uyar, sıra model_ids gibi, ilk yanıt seçili; ücretsizde token değil tek deneme hakkı düşer', async () => {
  behavior = {};
  await t.request('GET', '/models', tok('shape'));
  const before = await balance('shape');
  const r = await compare('shape', { question: '  Hangi dil?  ', model_ids: M.slice(0, 3) });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assertShape(r.body.data, fixture('comparison.json'));
  assert.equal(r.body.data.question, 'Hangi dil?');
  assert.deepEqual(r.body.data.answers.map((a) => a.model_id), M.slice(0, 3));
  assert.deepEqual(r.body.data.answers.map((a) => a.is_selected), [true, false, false]);
  assert.equal(r.body.data.answers[0].model_name, 'GPT-5.6');
  assert.equal(r.body.data.answers[0].content, `Yanıt: ${M[0]}`);
  assert.ok(r.body.data.answers.every((a) => a.latency_ms >= 1 && a.feedback === 'none'));
  assert.equal(await balance('shape'), before);
  assert.equal(await usage('shape', 'compare'), 1);
});

test('doğrulama: model sayısı, tekrar, boş soru, bilinmeyen alan, bozuk chat_id → 422; bilinmeyen model → 422', async () => {
  const q = 'Soru';
  for (const [i, body] of [
    { question: q, model_ids: [M[0]] },
    { question: q, model_ids: M.slice(0, 5) },
    { question: q, model_ids: [M[0], M[0]] },
    { question: '   ', model_ids: M.slice(0, 2) },
    { question: 'x'.repeat(4001), model_ids: M.slice(0, 2) },
    { question: q, model_ids: M.slice(0, 2), user_id: 'baskasi' },
    { question: q, model_ids: M.slice(0, 2), chat_id: 'yok' },
    { question: q, model_ids: [M[0], 'yok-model'] },
  ].entries()) assert.equal((await compare(`val${i}`, body)).status, 422, JSON.stringify(body)); // POST /compare dakikada 6 ile sınırlı → her denemeye ayrı kullanıcı
});

test('premium model: ücretsiz kullanıcıya 403 ve ücret düşmez', async () => {
  await t.request('GET', '/models', tok('prem'));
  const before = await balance('prem');
  const r = await compare('prem', { question: 'Soru', model_ids: [M[0], 'gpt-6-astra'] });
  assert.equal(r.status, 403);
  assert.equal(r.body.code, 'PREMIUM_REQUIRED');
  assert.equal(await balance('prem'), before);
});

test('ücretsiz deneme kullanıldıysa 403 PREMIUM_REQUIRED ve hiçbir model çalışmaz; Pro sınırsız', async () => {
  behavior = {};
  assert.equal((await compare('poor', { question: 'Soru', model_ids: M.slice(0, 2) })).status, 201);
  asked.length = 0;
  const r = await compare('poor', { question: 'Soru', model_ids: M.slice(0, 2) });
  assert.equal(r.status, 403);
  assert.equal(r.body.code, 'PREMIUM_REQUIRED');
  assert.equal(asked.length, 0);
  assert.equal(await usage('poor', 'compare'), 1);

  const pro = await t.deps.db.one('SELECT id FROM users WHERE firebase_uid = ?', ['poor']);
  await t.deps.db.run("INSERT INTO entitlements (user_id, entitlement, product_id, store, expires_at) VALUES (?, 'premium', 'x', 'APP_STORE', ?)", [pro.id, new Date(Date.now() + 90 * 86_400_000)]);
  assert.equal((await compare('poor', { question: 'Soru', model_ids: M.slice(0, 2) })).status, 201);
  assert.equal(await usage('poor', 'compare'), 1); // Pro'da hak sayılmaz
});

test('başarısız model boş içerik + 0 ms döner; deneme hakkı yine kullanılmış sayılır; ilk BAŞARILI yanıt seçili', async () => {
  behavior = { [M[0]]: new Error('düştü') };
  await t.request('GET', '/models', tok('partial'));
  const before = await balance('partial');
  const r = await compare('partial', { question: 'Soru', model_ids: M.slice(0, 3) });
  assert.equal(r.status, 201);
  const [a, b, c] = r.body.data.answers;
  assert.deepEqual([a.content, a.latency_ms, a.is_selected], ['', 0, false]);
  assert.deepEqual([b.is_selected, c.is_selected], [true, false]);
  assert.equal(await balance('partial'), before);
  assert.equal(await usage('partial', 'compare'), 1);
  behavior = {};
});

test('hepsi başarısızsa 502, deneme hakkı geri verilir, kayıt yok', async () => {
  behavior = { [M[0]]: new Error('a'), [M[1]]: new Error('b') };
  await t.request('GET', '/models', tok('allfail'));
  const before = await balance('allfail');
  const r = await compare('allfail', { question: 'Soru', model_ids: M.slice(0, 2) });
  assert.equal(r.status, 502);
  assert.equal(r.body.code, 'AI_UPSTREAM_ERROR');
  assert.equal(await balance('allfail'), before);
  assert.equal(await usage('allfail', 'compare'), 0);
  const u = await t.deps.db.one('SELECT id FROM users WHERE firebase_uid = ?', ['allfail']);
  assert.equal((await t.deps.db.query('SELECT id FROM comparisons WHERE user_id = ?', [u.id])).length, 0);
  behavior = {};
});

test('chat_id sahipliği: başkasının sohbeti → 404', async () => {
  const chat = (await t.request('POST', '/chats', { ...tok('chatowner'), body: { model_id: M[0] } })).body.data;
  const r = await compare('chatintruder', { question: 'Soru', model_ids: M.slice(0, 2), chat_id: chat.id });
  assert.equal(r.status, 404);
  assert.equal((await compare('chatowner', { question: 'Soru', model_ids: M.slice(0, 2), chat_id: chat.id })).status, 201);
});

test('model ekle: 201 sözleşme, ücretsizde mesaj hakkından düşer, aynı model ücretsiz mevcut yanıt, 4 üstü 409', async () => {
  const cmp = (await compare('add', { question: 'Soru', model_ids: M.slice(0, 2) })).body.data;
  const url = `/compare/${cmp.id}/answers`;
  const before = await balance('add');
  const r = await t.request('POST', url, { ...tok('add'), body: { model_id: M[2] } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assertShape(r.body.data, fixture('comparison_answer.json'));
  assert.equal(r.body.data.is_selected, false);
  assert.equal(await balance('add'), before);
  assert.equal(await usage('add', 'message'), 1);
  const again = await t.request('POST', url, { ...tok('add'), body: { model_id: M[2] } });
  assert.equal(again.status, 201);
  assert.equal(again.body.data.content, r.body.data.content);
  assert.equal(await usage('add', 'message'), 1);
  assert.equal((await t.request('POST', url, { ...tok('add'), body: { model_id: M[3] } })).status, 201);
  const over = await t.request('POST', url, { ...tok('add'), body: { model_id: M[4] } });
  assert.equal(over.status, 409);
  assert.equal(over.body.code, 'LIMIT_REACHED');
  assert.deepEqual((await answers(cmp.id)).map((a) => a.position), [0, 1, 2, 3]);
  assert.equal((await t.request('POST', url, { ...tok('add'), body: { model_id: M[2], x: 1 } })).status, 422);
});

test('model ekle: üretim hatasında 502 + mesaj hakkı iade', async () => {
  const cmp = (await compare('addfail', { question: 'Soru', model_ids: M.slice(0, 2) })).body.data;
  behavior = { [M[2]]: new Error('düştü') };
  const before = await balance('addfail');
  const r = await t.request('POST', `/compare/${cmp.id}/answers`, { ...tok('addfail'), body: { model_id: M[2] } });
  assert.equal(r.status, 502);
  assert.equal(await balance('addfail'), before);
  assert.equal(await usage('addfail', 'message'), 0);
  assert.equal((await answers(cmp.id)).length, 2);
  behavior = {};
});

test('geri bildirim: kaydedilir, null döner; bilinmeyen yanıt / değer', async () => {
  const cmp = (await compare('fb', { question: 'Soru', model_ids: M.slice(0, 2) })).body.data;
  const url = (m) => `/compare/${cmp.id}/answers/${m}/feedback`;
  const r = await t.request('PATCH', url(M[1]), { ...tok('fb'), body: { feedback: 'liked' } });
  assert.equal(r.status, 200);
  assert.equal(r.body.data, null);
  assert.deepEqual((await answers(cmp.id)).map((a) => a.feedback), ['none', 'liked']);
  await t.request('PATCH', url(M[1]), { ...tok('fb'), body: { feedback: 'none' } });
  assert.equal((await answers(cmp.id))[1].feedback, 'none');
  assert.equal((await t.request('PATCH', url('yok'), { ...tok('fb'), body: { feedback: 'liked' } })).status, 404);
  assert.equal((await t.request('PATCH', url(M[0]), { ...tok('fb'), body: { feedback: 'super' } })).status, 422);
});

test('sohbete devam: yeni sohbet açılır, mesajlar yazılır, seçim güncellenir, ek ücret yok', async () => {
  const question = 'Uzun bir soru: ' + 'a'.repeat(100);
  const cmp = (await compare('cont', { question, model_ids: M.slice(0, 2) })).body.data;
  const before = await balance('cont');
  const r = await t.request('POST', `/compare/${cmp.id}/continue`, { ...tok('cont'), body: { model_id: M[1] } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assertShape(r.body.data, fixture('chat.json'));
  assert.equal(r.body.data.model_id, M[1]);
  assert.equal(r.body.data.kind, 'standard');
  assert.equal(r.body.data.title, question.slice(0, 60));
  assert.equal(r.body.data.message_count, 2);
  assert.equal(await balance('cont'), before);
  assert.deepEqual((await answers(cmp.id)).map((a) => Boolean(a.is_selected)), [false, true]);
  const msgs = await t.request('GET', `/chats/${r.body.data.id}/messages`, tok('cont'));
  assert.deepEqual(msgs.body.data.items.map((m) => m.role), ['user', 'assistant']);
  assert.equal(msgs.body.data.items[0].content, question);
  assert.equal(msgs.body.data.items[1].content, `Yanıt: ${M[1]}`);
  assert.equal((await t.request('POST', `/compare/${cmp.id}/continue`, { ...tok('cont'), body: { model_id: 'yok' } })).status, 404);
});

test('sohbete devam: chat_id varsa o sohbetin modeli değişir, mesajlar eklenir', async () => {
  const chat = (await t.request('POST', '/chats', { ...tok('contchat'), body: { model_id: M[0] } })).body.data;
  const cmp = (await compare('contchat', { question: 'Soru', model_ids: M.slice(0, 2), chat_id: chat.id })).body.data;
  const r = await t.request('POST', `/compare/${cmp.id}/continue`, { ...tok('contchat'), body: { model_id: M[1] } });
  assert.equal(r.status, 200);
  assert.equal(r.body.data.id, chat.id);
  assert.equal(r.body.data.model_id, M[1]);
  assert.equal(r.body.data.message_count, 2);
});

test('sahiplik: başkasının karşılaştırması → 404 (ekle / devam / geri bildirim)', async () => {
  const cmp = (await t.request('POST', '/compare', { token: 'test:owner', body: { question: 'Gizli', model_ids: M.slice(0, 2) } })).body.data;
  const asIntruder = (method, url, body) => t.request(method, url, { token: 'test:intruder', body });
  assert.equal((await asIntruder('POST', `/compare/${cmp.id}/answers`, { model_id: M[2] })).status, 404);
  assert.equal((await asIntruder('POST', `/compare/${cmp.id}/continue`, { model_id: M[0] })).status, 404);
  assert.equal((await asIntruder('PATCH', `/compare/${cmp.id}/answers/${M[0]}/feedback`, { feedback: 'liked' })).status, 404);
  assert.equal((await answers(cmp.id)).length, 2);
});

test('hesap silinince karşılaştırmalar da silinir (cascade)', async () => {
  const cmp = (await compare('gone', { question: 'x', model_ids: M.slice(0, 2) })).body.data;
  await t.request('DELETE', '/account', { token: 'test:gone' });
  await t.deps.account.purgeDue();
  assert.equal((await t.deps.db.query('SELECT id FROM comparisons WHERE id = ?', [cmp.id])).length, 0);
  assert.equal((await answers(cmp.id)).length, 0);
});
