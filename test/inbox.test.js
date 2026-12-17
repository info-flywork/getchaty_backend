'use strict';

// Bildirimler ekranı: biten stüdyo işleri listelenir, okunmamış sayılır, "okundu" sonrası sıfırlanır.
const assert = require('node:assert/strict');
const { test, before, after } = require('node:test');
const { randomUUID } = require('node:crypto');
const { setup } = require('./helpers');

/** @type {Awaited<ReturnType<typeof setup>>} */
let t;
before(async () => { t = await setup(); });
after(() => t.close());

const userOf = async (uid) => {
  await t.request('GET', '/account', { token: `test:${uid}` });
  return t.deps.db.one('SELECT id FROM users WHERE firebase_uid = ?', [uid]);
};
const addTask = (userId, kind, status, input, result) => t.deps.db.run(
  'INSERT INTO tasks (id, user_id, kind, status, input, result) VALUES (?, ?, ?, ?, ?, ?)',
  [randomUUID(), userId, kind, status, JSON.stringify(input), result ? JSON.stringify(result) : null],
);

test('GET /notifications: biten stüdyo işleri, okunmamış sayısı; seen sonrası okundu', async () => {
  const token = 'test:ib1';
  const user = await userOf('ib1');
  assert.equal((await t.request('GET', '/notifications')).status, 401);
  await addTask(user.id, 'studio.youtube', 'done', { title: 'Bütçe yapma' }, { chat_id: 'c1' });
  await addTask(user.id, 'studio.video', 'failed', { prompt: 'Deniz kenarı' }, null);
  await addTask(user.id, 'studio.image', 'running', { prompt: 'sürüyor' }, null); // bitmedi
  await addTask(user.id, 'studio.image', 'done', { prompt: 'sohbet', chat_message_id: 'm1' }, { media_id: 'x' }); // sohbet içi
  await addTask(user.id, 'mission.run', 'done', {}, {}); // stüdyo değil

  const r = await t.request('GET', '/notifications', { token });
  assert.equal(r.status, 200);
  assert.equal(r.body.data.unread, 2);
  const byKind = Object.fromEntries(r.body.data.items.map((i) => [i.kind, i]));
  assert.deepEqual(Object.keys(byKind).sort(), ['video', 'youtube']);
  assert.deepEqual([byKind.youtube.title, byKind.youtube.status, byKind.youtube.chat_id, byKind.youtube.read], ['Bütçe yapma', 'done', 'c1', false]);
  assert.deepEqual([byKind.video.title, byKind.video.status], ['Deniz kenarı', 'failed']);

  const seen = await t.request('POST', '/notifications/seen', { token });
  assert.equal(seen.body.data.unread, 0);
  const after2 = await t.request('GET', '/notifications', { token });
  assert.equal(after2.body.data.unread, 0);
  assert.ok(after2.body.data.items.every((i) => i.read));
});
