'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { test, before, after } = require('node:test');
const { setup } = require('./helpers');
const { parseReport } = require('../src/modules/missions/service');

/** @type {Awaited<ReturnType<typeof setup>>} */
let t;
/** Yapay zekâ çağrılarını tutar / sahteler (gerçek dış API çağrılmaz) */
const ai = { calls: /** @type {any[]} */ ([]), gate: /** @type {Promise<void> | null} */ (null), mode: 'ok' };

const sections = { sections: [{ title: 'Özet', body: 'Gövde 1' }, { title: 'Öneriler', body: 'Gövde 2' }] };
async function fakeAi(_url, init) {
  const body = JSON.parse(init.body);
  ai.calls.push(body);
  if (ai.gate) await ai.gate;
  if (ai.mode === 'down') return { ok: false, status: 500, json: async () => ({}) };
  const last = body.messages[body.messages.length - 1].content;
  if (ai.mode === 'badonce' && last.includes('Reply ONLY with JSON')) {
    ai.mode = 'ok';
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'rapor değil' } }] }) };
  }
  const content = last.includes('Reply ONLY with JSON')
    ? (ai.mode === 'badjson' ? 'rapor değil' : `\`\`\`json\n${JSON.stringify(sections)}\n\`\`\``)
    : (ai.mode === 'longnotes' ? `${'Uzun not. '.repeat(700)}NOT_SONU` : 'Adım notları');
  return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }) };
}

before(async () => {
  process.env.OPENROUTER_API_KEY = 'sk-test';
  t = await setup({ overrides: { aiFetch: fakeAi, aiRetryMs: 1 } });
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

/** Kullanıcıyı oluşturur (ilk istek) ve satırını döner */
async function user(uid, { pro = false } = {}) {
  await t.request('GET', '/missions/templates', { token: `test:${uid}` });
  const u = await t.deps.db.one('SELECT id, locale FROM users WHERE firebase_uid = ?', [uid]);
  if (pro) await t.deps.db.run("INSERT INTO entitlements (user_id, entitlement) VALUES (?, 'premium')", [u.id]);
  return u;
}

const balance = (u) => t.deps.wallet.balance({ id: u.id });
/** Ücretsiz görev denemesi kullanıldı mı (0 / 1) */
const trials = async (u) => Number((await t.deps.db.one("SELECT COUNT(*) AS n FROM free_usage WHERE user_id = ? AND kind = 'mission'", [u.id])).n);
const start = (uid, body) => t.request('POST', '/missions', { token: `test:${uid}`, body: { template_id: 'mt_1', goal: 'Evcil hayvan maması pazarı', ...body } });

/** Görev bitene (running dışı) kadar sorgular */
async function settled(uid, id) {
  for (let i = 0; i < 100; i += 1) {
    const r = await t.request('GET', `/missions/${id}`, { token: `test:${uid}` });
    if (r.body.data.status !== 'running') return r.body.data;
    await new Promise((ok) => setTimeout(ok, 50));
  }
  throw new Error('görev bitmedi');
}

/** Dosya kaydı (files modülünün yükleme ucu yerine doğrudan) */
async function addFile(userId, text) {
  const id = randomUUID();
  await t.deps.db.run(
    "INSERT INTO user_files (id, user_id, kind, name, mime_type, size_bytes, path, extracted_text, text_done) VALUES (?, ?, 'text', 'cv.txt', 'text/plain', 10, ?, ?, 1)",
    [id, userId, `files/${id}.txt`, text]);
  return id;
}

test('GET /missions/templates kimlik ister', async () => {
  assert.equal((await t.request('GET', '/missions/templates')).status, 401);
});

test('GET /missions/templates sözleşmeye uyar; sırayla, kullanıcının dilinde; ikinci istek veritabanına gitmez', async () => {
  const r = await t.request('GET', '/missions/templates', { token: 'test:a' });
  assert.equal(r.status, 200);
  assertShape(r.body.data, fixture('mission_templates.json'));
  const items = r.body.data.items;
  assert.deepEqual(items.map((i) => i.id), ['mt_1', 'mt_2', 'mt_3', 'mt_4', 'mt_5']);
  assert.deepEqual(items.map((i) => i.step_count), [4, 3, 3, 2, 3]);
  assert.equal(items[0].title, 'Pazar araştırması'); // varsayılan dil tr
  assert.equal(r.body.data.next_cursor, null);
  const u = await user('a');
  await t.deps.db.run("UPDATE users SET locale = 'en' WHERE id = ?", [u.id]);
  const en = await t.request('GET', '/missions/templates', { token: 'test:a' });
  assert.equal(en.body.data.items[0].title, 'Market research');
  assert.equal((await t.request('GET', '/missions/templates', { token: 'test:a' })).queries, 1); // yalnızca kimlik
});

test('POST /missions kimlik ister', async () => {
  assert.equal((await t.request('POST', '/missions')).status, 401);
});

test('POST /missions doğrulama: kısa hedef, fazla alan, kötü media_id → 422; bilinmeyen şablon → 404', async () => {
  await user('v');
  assert.equal((await start('v', { goal: 'ab' })).status, 422);
  assert.equal((await start('v', { goal: 'x'.repeat(2001) })).status, 422);
  assert.equal((await start('v', { user_id: 'baskasi' })).status, 422);
  assert.equal((await start('v', { media_id: 'x' })).status, 422);
  assert.equal((await start('v', { template_id: 'mt_yok' })).status, 404);
});

test('POST /missions → 201 MissionRun; görev adım adım tamamlanır; ücretsiz kullanıcı token değil tek deneme hakkı kullanır', async () => {
  const u = await user('flow');
  const before = await balance(u);
  const r = await start('flow');
  assert.equal(r.status, 201);
  assertShape(r.body.data, fixture('mission_run.json'));
  const run = r.body.data;
  assert.equal(run.status, 'running');
  assert.equal(run.title, 'Pazar araştırması');
  assert.deepEqual(run.steps.map((s) => s.id), ['scope', 'competitors', 'pricing', 'report']);
  assert.ok(run.task_id);
  assert.equal(await balance(u), before);
  assert.equal(await trials(u), 1);

  const done = await settled('flow', run.id);
  assert.equal(done.status, 'completed');
  assert.equal(done.completed_steps, 4);
  assert.ok(done.steps.every((s) => s.status === 'done' && s.detail));
  assert.deepEqual(done.report, sections.sections);
  assert.equal(done.is_saved, false);
  // görev satırı, iş işleyicisi döndükten sonra 'done' olur (mission 'completed' ondan önce yazılır)
  let task = await t.deps.db.one('SELECT status, progress FROM tasks WHERE id = ?', [run.task_id]);
  for (let i = 0; i < 40 && task.status !== 'done'; i += 1) {
    await new Promise((ok) => setTimeout(ok, 50));
    task = await t.deps.db.one('SELECT status, progress FROM tasks WHERE id = ?', [run.task_id]);
  }
  assert.equal(task.status, 'done');
  // adım çıktıları sonraki adıma bağlam olur
  assert.ok(ai.calls.some((c) => c.messages[1].content.includes('Adım notları')));
});

test('save: yalnızca tamamlanmışta; çalışırken 409 NOT_COMPLETED; sonra is_saved true', async () => {
  await user('sv');
  ai.gate = new Promise((ok) => { ai.release = ok; });
  const run = (await start('sv')).body.data;
  const bad = await t.request('POST', `/missions/${run.id}/save`, { token: 'test:sv' });
  assert.equal(bad.status, 409);
  assert.equal(bad.body.code, 'NOT_COMPLETED');
  ai.gate = null;
  ai.release();
  await settled('sv', run.id);
  const ok = await t.request('POST', `/missions/${run.id}/save`, { token: 'test:sv' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.data, null);
  assert.equal((await t.request('GET', `/missions/${run.id}`, { token: 'test:sv' })).body.data.is_saved, true);
});

test('requires_file: dosyasız → 422 FILE_REQUIRED; başkasının dosyası → 404; kendi dosyası metne dönüşüp göreve girer', async () => {
  const me = await user('cv');
  const other = await user('cv2');
  const body = { template_id: 'mt_4', goal: 'CV mi iyileştir' };
  const none = await t.request('POST', '/missions', { token: 'test:cv', body });
  assert.equal(none.status, 422);
  assert.equal(none.body.code, 'FILE_REQUIRED');
  const foreign = await addFile(other.id, 'gizli');
  assert.equal((await t.request('POST', '/missions', { token: 'test:cv', body: { ...body, media_id: foreign } })).status, 404);
  assert.equal(await trials(me), 0); // reddedilen istek deneme hakkı yemez
  const mine = await addFile(me.id, 'Ahmet CV metni');
  const r = await t.request('POST', '/missions', { token: 'test:cv', body: { ...body, media_id: mine } });
  assert.equal(r.status, 201);
  assert.equal((await settled('cv', r.body.data.id)).status, 'completed');
  assert.ok(ai.calls.some((c) => c.messages[1].content.includes('Ahmet CV metni')));
});

test('ücretsiz: ikinci görev 403 PREMIUM_REQUIRED (görev oluşmaz); Pro’da görev 50 token', async () => {
  const u = await user('poor');
  await settled('poor', (await start('poor')).body.data.id);
  const r = await start('poor');
  assert.equal(r.status, 403);
  assert.equal(r.body.code, 'PREMIUM_REQUIRED');
  assert.equal((await t.deps.db.one('SELECT COUNT(*) AS n FROM mission_runs WHERE user_id = ?', [u.id])).n, 1);

  const pro = await user('pro', { pro: true });
  const before = await balance(pro);
  const run = (await start('pro')).body.data;
  await settled('pro', run.id);
  assert.equal(await balance(pro), before - 50);
});

test('en fazla 2 çalışan görev → 409 LIMIT_REACHED; durdurunca yenisi başlar; durdurma: iptal, iş CANCELLED, ilerlemiş görevde iade yok', async () => {
  await user('lim', { pro: true });
  ai.gate = new Promise((ok) => { ai.release = ok; });
  const a = (await start('lim')).body.data;
  const b = (await start('lim')).body.data;
  const third = await start('lim');
  assert.equal(third.status, 409);
  assert.equal(third.body.code, 'LIMIT_REACHED');

  const stop = await t.request('POST', `/missions/${a.id}/stop`, { token: 'test:lim' });
  assert.equal(stop.status, 200);
  assert.equal(stop.body.data, null);
  assert.equal((await t.request('GET', `/missions/${a.id}`, { token: 'test:lim' })).body.data.status, 'cancelled');
  const task = await t.deps.db.one('SELECT status, error FROM tasks WHERE id = ?', [a.task_id]);
  assert.deepEqual([task.status, task.error], ['failed', 'CANCELLED']);
  assert.equal((await start('lim')).status, 201); // yer açıldı

  ai.gate = null;
  ai.release();
  assert.equal((await settled('lim', b.id)).status, 'completed');
  // iptal edilen görev iş bitince de iptal kalır, rapor yazılmaz
  const after = (await t.request('GET', `/missions/${a.id}`, { token: 'test:lim' })).body.data;
  assert.equal(after.status, 'cancelled');
  assert.deepEqual(after.report, []);
  // bitmiş / iptal görevde durdurma idempotent
  assert.equal((await t.request('POST', `/missions/${b.id}/stop`, { token: 'test:lim' })).status, 200);
});

test('durdur: hiçbir adım bitmediyse deneme hakkı geri verilir', async () => {
  const u = await user('refund');
  ai.gate = new Promise((ok) => { ai.release = ok; });
  const run = (await start('refund')).body.data;
  assert.equal(await trials(u), 1);
  await t.request('POST', `/missions/${run.id}/stop`, { token: 'test:refund' });
  assert.equal(await trials(u), 0);
  ai.gate = null;
  ai.release();
  await new Promise((ok) => setTimeout(ok, 200));
  assert.equal(await trials(u), 0);
  assert.equal((await start('refund')).status, 201); // hak geri geldi
});

test('hata: yapay zekâ servisi düşerse görev failed + deneme hakkı iade; bozuk rapor JSON → failed', async () => {
  const u = await user('fail');
  ai.mode = 'down';
  const a = (await start('fail')).body.data;
  const done = await settled('fail', a.id);
  assert.equal(done.status, 'failed');
  assert.equal(await trials(u), 0);
  assert.equal((await t.deps.db.one('SELECT status FROM tasks WHERE id = ?', [a.task_id])).status, 'failed');

  ai.mode = 'badjson';
  const b = (await start('fail')).body.data;
  assert.equal((await settled('fail', b.id)).status, 'failed');
  assert.equal(await trials(u), 0);
  ai.mode = 'ok';
});

test('rapor yarıda kesilirse tamamlanan bölümler kurtarılır; tamamen bozuksa son adım bir kez daha denenir', async () => {
  const cut = '```json\n{"sections":[{"title":"Bir","body":"Tam \\"gövde\\"\nikinci satır"},{"title":"İki","body":"yarım kal';
  assert.deepEqual(parseReport(cut), [{ title: 'Bir', body: 'Tam "gövde"\nikinci satır' }]);
  assert.throws(() => parseReport('rapor değil'));

  await user('once');
  ai.mode = 'badonce';
  const run = (await start('once')).body.data;
  const done = await settled('once', run.id);
  ai.mode = 'ok';
  assert.equal(done.status, 'completed');
  assert.equal(done.completed_steps, 4);
});

test('uzun ara adım notu sonraki adıma ve rapora kesilmeden geçer', async () => {
  await user('uzun');
  ai.mode = 'longnotes';
  ai.calls.length = 0;
  try {
    const r = await start('uzun');
    assert.equal((await settled('uzun', r.body.data.id)).status, 'completed');
  } finally { ai.mode = 'ok'; }
  const report = ai.calls.at(-1);
  assert.equal(report.messages.at(-1).content.split('NOT_SONU').length - 1, 3); // 3 ara adımın da sonu raporda
  for (const c of ai.calls) assert.ok(c.max_tokens >= 4000);
});

test('retry: başarısız görev aynı hedef ve dosyayla yeni görev olarak başlar; tamamlanmışta 409; başkasınınki 404', async () => {
  const u = await user('again');
  const file = await addFile(u.id, 'Tekrar CV metni');
  ai.mode = 'down';
  const first = (await start('again', { template_id: 'mt_4', goal: 'CV mi iyileştir', media_id: file })).body.data;
  assert.equal((await settled('again', first.id)).status, 'failed');
  ai.mode = 'ok';
  await user('stranger');
  assert.equal((await t.request('POST', `/missions/${first.id}/retry`, { token: 'test:stranger' })).status, 404);
  assert.equal((await t.request('POST', `/missions/${first.id}/retry`)).status, 401);
  ai.calls.length = 0;
  const r = await t.request('POST', `/missions/${first.id}/retry`, { token: 'test:again' });
  assert.equal(r.status, 201);
  assert.notEqual(r.body.data.id, first.id);
  assert.equal(r.body.data.goal, 'CV mi iyileştir');
  assert.equal((await settled('again', r.body.data.id)).status, 'completed');
  assert.ok(ai.calls.some((c) => c.messages[1].content.includes('Tekrar CV metni')));
  const again = await t.request('POST', `/missions/${r.body.data.id}/retry`, { token: 'test:again' });
  assert.equal(again.status, 409);
  assert.equal(again.body.code, 'NOT_RETRYABLE');
});

test('sahiplik: başkasının görevi görünmez / durdurulamaz / kaydedilemez (404)', async () => {
  await user('owner');
  await user('intruder');
  const mine = (await start('owner')).body.data;
  await settled('owner', mine.id);
  for (const [m, url] of [['GET', `/missions/${mine.id}`], ['POST', `/missions/${mine.id}/stop`], ['POST', `/missions/${mine.id}/save`]]) {
    assert.equal((await t.request(m, url, { token: 'test:intruder' })).status, 404, `${m} ${url}`);
  }
  assert.equal((await t.request('GET', `/missions/${randomUUID()}`, { token: 'test:owner' })).status, 404);
  assert.equal((await t.request('GET', `/missions/${mine.id}`, { token: 'test:owner' })).body.data.is_saved, false);
});

test('POST /missions/:id/stop ve /save kimlik ister; GET /missions/:id kimlik ister', async () => {
  assert.equal((await t.request('GET', '/missions/x1')).status, 401);
  assert.equal((await t.request('POST', '/missions/x1/stop')).status, 401);
  assert.equal((await t.request('POST', '/missions/x1/save')).status, 401);
});

test('performans: görev ilerlemesi sorgusu çok satırlı tabloda', async () => {
  const me = await user('perf');
  const other = await user('perfother');
  const steps = JSON.stringify([{ id: 'a', title: 'A', detail: '', status: 'pending' }]);
  await t.seedRows('mission_runs', 2000, (i) => ({
    id: randomUUID(), user_id: i % 2 ? other.id : me.id, template_id: 'mt_1', goal: `g${i}`, status: 'completed',
    steps, report: '[]', created_at: new Date(Date.now() - i * 1000),
  }));
  const id = (await t.deps.db.one('SELECT id FROM mission_runs WHERE user_id = ? LIMIT 1', [me.id])).id;
  const p = await t.perf('GET', `/missions/${id}`, { token: 'test:perf' });
  assert.ok(p.p95 <= 120, `p95 ${p.p95}`);
  assert.ok(p.maxQueries <= 5, `${p.maxQueries} sorgu`);
  assert.ok(p.bytes <= 60_000);
  const l = await t.perf('GET', '/missions/templates', { token: 'test:perf' });
  assert.ok(l.p95 <= 120 && l.maxQueries <= 5 && l.bytes <= 60_000);
});
