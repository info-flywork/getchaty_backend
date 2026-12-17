'use strict';

const { RealtimeSession } = require('./openai_realtime');
const { ElevenStream } = require('./eleven_stream');

const LANGS = {
  tr: 'Turkish', en: 'English', de: 'German', es: 'Spanish', fr: 'French', it: 'Italian',
  pt: 'Portuguese', ru: 'Russian', ja: 'Japanese', ko: 'Korean', zh: 'Chinese', ar: 'Arabic', hi: 'Hindi',
};

/** @param {string} lang */
const instructionsFor = (lang) => `You are GetChaty, a friendly and smart AI assistant on a live voice call.
Always reply in ${LANGS[lang] ?? 'the user\'s language'} unless the user explicitly asks for another language.
This is spoken conversation: answer naturally and concisely, usually 1-3 short sentences.
Never use markdown, lists, emojis, code blocks or URLs — everything you write is read aloud.
If the user asks for something long (a recipe, steps), give the key points briefly and offer to continue.
Write every number, date, time, price and unit fully as words in the reply language (e.g. "yüz elli gram", not "150 g"); never use digits or symbols.
Sometimes the user's camera is on and a photo of what they are looking at is attached to their message.
Then answer about what you actually see in the photo; describe only what is visible and do not mention "the photo" or "the image" — talk as if you are looking through their camera.`;

/**
 * Mikrofon PCM16 16 kHz → 24 kHz (OpenAI Realtime 24 kHz ister), doğrusal ara değer.
 * @param {Buffer} pcm
 */
function upsample16to24(pcm) {
  const n = Math.floor(pcm.length / 2);
  if (n < 2) return Buffer.alloc(0);
  const outN = Math.floor((n * 3) / 2);
  const out = Buffer.alloc(outN * 2);
  for (let i = 0; i < outN; i++) {
    const pos = (i * 2) / 3;
    const j = Math.floor(pos);
    const f = pos - j;
    const a = pcm.readInt16LE(j * 2);
    const b = j + 1 < n ? pcm.readInt16LE((j + 1) * 2) : a;
    out.writeInt16LE(Math.round(a + (b - a) * f), i * 2);
  }
  return out;
}

/**
 * Tek bir canlı sesli görüşme. İstemci protokolü:
 *  istemci → sunucu: ikili çerçeve = mikrofon PCM16 16 kHz mono;
 *    JSON { type: 'frame', jpeg } (kamera karesi), { type: 'camera', on }, { type: 'voice', voice },
 *    { type: 'barge_in' } (kullanıcı AI'ın sözünü kesti), { type: 'playback_done' }, { type: 'ping' }
 *  sunucu → istemci: { type: 'ready' }, { type: 'state', state: listening|thinking|speaking },
 *    { type: 'user_text', text }, { type: 'ai_text', delta }, ikili çerçeve = AI sesi (PCM16 24 kHz),
 *    { type: 'ai_audio_end' }, { type: 'error', code }
 * @param {import('ws').WebSocket} client
 * @param {{ voiceId: string, language: string, logger: any, voiceOf?: (id: string) => string,
 *   Realtime?: typeof RealtimeSession, Eleven?: typeof ElevenStream }} o
 */
async function runCall(client, o) {
  const Realtime = o.Realtime ?? RealtimeSession;
  const Eleven = o.Eleven ?? ElevenStream;
  const send = (obj) => { if (client.readyState === 1) client.send(JSON.stringify(obj)); };
  let state = 'listening';
  const setState = (s) => { if (state !== s) { state = s; send({ type: 'state', state: s }); } };

  /** @type {ElevenStream | null} */
  let tts = null;
  let turn = 0;
  // AI konuşurken (istemci çalmayı bitirene kadar) mikrofon sesi OpenAI'ye
  // gönderilmez: hoparlörden gelen kendi sesini "kullanıcı" sanmasın.
  let micBlocked = false;

  let voiceId = o.voiceId;
  // Kamera açıksa istemcinin gönderdiği son kare (konuşma başlarken çekilir)
  /** @type {{ jpeg: string, at: number } | null} */
  let frame = null;
  let rt;
  try {
    rt = new Realtime({ instructions: instructionsFor(o.language) });
    await rt.connect();
  } catch (err) {
    o.logger.error('voice_live_openai_failed', { err });
    send({ type: 'error', code: 'UNAVAILABLE' });
    client.close(1011);
    return;
  }

  const stopAi = () => {
    turn++;
    tts?.abort();
    tts = null;
    rt.cancelResponse();
    micBlocked = false;
  };

  rt.on('ready', () => { send({ type: 'ready' }); send({ type: 'state', state: 'listening' }); });
  rt.on('speech_started', () => { if (!micBlocked) send({ type: 'user_speaking' }); });
  rt.on('error', (err) => o.logger.warn('voice_live_openai_error', { message: err.message }));
  client.on('close', (code) => o.logger.info('voice_live_end', { code }));
  rt.on('closed', () => {
    o.logger.warn('voice_live_openai_closed', { info: rt.closeInfo });
    if (client.readyState === 1) client.close(1011);
  });

  rt.on('user_transcript', ({ text }) => {
    // Çok kısa / boş (gürültü, öksürük): yok say
    if ((text.match(/[\p{L}\p{N}]/gu) ?? []).length < 2) {
      if (state === 'thinking' && !tts) setState('listening');
      return;
    }
    if (state !== 'listening') stopAi(); // yeni söz → önceki cevap iptal
    send({ type: 'user_text', text });
    setState('thinking');
    if (frame && Date.now() - frame.at < 20_000) {
      rt.addImage(frame.jpeg);
      frame = null; // aynı kare bir kez
    }
    const my = ++turn;
    pendingText = '';
    const stream = new Eleven({ voiceId });
    tts = stream;
    let gotAudio = false;
    stream.on('audio', (pcm) => {
      if (my !== turn) return;
      if (!gotAudio) { gotAudio = true; micBlocked = true; setState('speaking'); }
      if (client.readyState === 1) client.send(pcm, { binary: true });
    });
    stream.on('done', () => {
      if (my !== turn) return;
      tts = null;
      send({ type: 'ai_audio_end' });
      if (!gotAudio) { micBlocked = false; setState('listening'); }
    });
    stream.on('error', (err) => {
      if (my !== turn) return;
      o.logger.warn('voice_live_tts_error', { message: err.message });
      tts = null;
      micBlocked = false;
      send({ type: 'error', code: 'TTS_FAILED' });
      setState('listening');
    });
    stream.start().catch((err) => stream.emit('error', err));
    rt.createResponse();
  });

  // Ses servisine yalnız tam kelimeler gider: "1" ve "50" ayrı parçalarda
  // okunup kekelemesin.
  let pendingText = '';
  rt.on('text_delta', ({ delta }) => {
    if (!tts) return;
    send({ type: 'ai_text', delta });
    pendingText += delta;
    const cut = Math.max(pendingText.lastIndexOf(' '), pendingText.lastIndexOf('\n'));
    if (cut > 0) {
      tts.sendText(pendingText.slice(0, cut + 1));
      pendingText = pendingText.slice(cut + 1);
    }
  });
  rt.on('text_done', () => {
    if (pendingText) tts?.sendText(pendingText);
    pendingText = '';
    tts?.finish();
  });

  client.on('message', (data, isBinary) => {
    if (isBinary) {
      if (!micBlocked) rt.appendAudio(upsample16to24(Buffer.isBuffer(data) ? data : Buffer.from(/** @type {any} */ (data))));
      return;
    }
    let m;
    try { m = JSON.parse(data.toString()); } catch { return; }
    if (m.type === 'ping') send({ type: 'pong' });
    else if (m.type === 'frame' && typeof m.jpeg === 'string' && m.jpeg.length < 700_000) {
      frame = { jpeg: m.jpeg, at: Date.now() };
    } else if (m.type === 'camera' && m.on === false) {
      frame = null;
    } else if (m.type === 'voice' && typeof m.voice === 'string' && o.voiceOf) {
      voiceId = o.voiceOf(m.voice); // sonraki cevaptan itibaren
    }
    else if (m.type === 'barge_in') {
      stopAi();
      rt.clearAudio();
      setState('listening');
    } else if (m.type === 'playback_done') {
      if (!tts) { micBlocked = false; rt.clearAudio(); setState('listening'); }
    }
  });

  client.on('close', () => {
    tts?.abort();
    rt.close();
  });
}

module.exports = { runCall, instructionsFor, upsample16to24 };
