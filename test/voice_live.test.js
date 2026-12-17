'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const EventEmitter = require('node:events');
const { runCall } = require('../src/modules/voice_live/call');

class FakeClient extends EventEmitter {
  constructor() { super(); this.readyState = 1; this.sent = []; }
  send(d) { this.sent.push(Buffer.isBuffer(d) ? { bin: d.length } : JSON.parse(d)); }
  close() { this.readyState = 3; }
}
class FakeRt extends EventEmitter {
  constructor() { super(); FakeRt.last = this; this.audio = 0; this.responses = 0; this.cancelled = 0; }
  async connect() {}
  appendAudio() { this.audio++; }
  clearAudio() {}
  addImage(j) { this.images = (this.images ?? []).concat(j); }
  createResponse() { this.responses++; this.responseId = 'r'; }
  cancelResponse() { this.cancelled++; }
  close() {}
}
class FakeTts extends EventEmitter {
  constructor() { super(); FakeTts.last = this; this.text = ''; }
  async start() {}
  sendText(t) { this.text += t; }
  finish() { setImmediate(() => { this.emit('audio', Buffer.alloc(4800)); this.emit('done'); }); }
  abort() { this.aborted = true; this.removeAllListeners(); }
}
const logger = { info() {}, warn() {}, error() {} };
const tick = () => new Promise((r) => setImmediate(r));

test('canlı görüşme: söz → cevap sesi → çalma bitince yeniden dinler', async () => {
  const c = new FakeClient();
  await runCall(c, { voiceId: 'v', language: 'tr', logger, Realtime: FakeRt, Eleven: FakeTts });
  const rt = FakeRt.last;
  rt.emit('ready');
  c.emit('message', Buffer.alloc(960), true);
  assert.equal(rt.audio, 1);
  rt.emit('user_transcript', { text: 'Merhaba nasılsın' });
  assert.equal(rt.responses, 1);
  rt.emit('text_delta', { delta: 'İyiyim, ' });
  rt.emit('text_delta', { delta: 'teşekkürler.' });
  rt.emit('text_done');
  await tick(); await tick();
  assert.equal(FakeTts.last.text, 'İyiyim, teşekkürler.');
  assert.ok(c.sent.some((m) => m.bin === 4800));
  assert.ok(c.sent.some((m) => m.type === 'state' && m.state === 'speaking'));
  // AI konuşurken mikrofon OpenAI'ye gitmez (yankı)
  c.emit('message', Buffer.alloc(960), true);
  assert.equal(rt.audio, 1);
  c.emit('message', Buffer.from(JSON.stringify({ type: 'playback_done' })), false);
  assert.equal(c.sent.at(-1).state, 'listening');
  c.emit('message', Buffer.alloc(960), true);
  assert.equal(rt.audio, 2);
});

test('canlı görüşme: söz kesme AI cevabını durdurur, gürültü yok sayılır', async () => {
  const c = new FakeClient();
  await runCall(c, { voiceId: 'v', language: 'en', logger, Realtime: FakeRt, Eleven: FakeTts });
  const rt = FakeRt.last;
  rt.emit('user_transcript', { text: 'a' });
  assert.equal(rt.responses, 0);
  rt.emit('user_transcript', { text: 'tell me a story' });
  const tts = FakeTts.last;
  c.emit('message', Buffer.from(JSON.stringify({ type: 'barge_in' })), false);
  assert.ok(tts.aborted);
  assert.equal(rt.cancelled, 1);
  assert.equal(c.sent.at(-1).state, 'listening');
});

test('canlı görüşme: kamera karesi sıradaki cevaba eklenir', async () => {
  const c = new FakeClient();
  await runCall(c, { voiceId: 'v', language: 'tr', logger, Realtime: FakeRt, Eleven: FakeTts });
  const rt = FakeRt.last;
  c.emit('message', Buffer.from(JSON.stringify({ type: 'frame', jpeg: 'QUJD' })), false);
  rt.emit('user_transcript', { text: 'bu bitki neden sararıyor' });
  assert.deepEqual(rt.images, ['QUJD']);
  assert.equal(rt.responses, 1);
});
