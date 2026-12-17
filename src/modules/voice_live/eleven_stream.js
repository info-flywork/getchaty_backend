'use strict';

const WebSocket = require('ws');
const EventEmitter = require('node:events');
const { extra } = require('../../config/env');

/**
 * ElevenLabs akışlı okuma (cevap başına): metin parça parça gelir, ses
 * (PCM16 24 kHz mono) parça parça döner. Olaylar: audio(Buffer), done, error.
 */
class ElevenStream extends EventEmitter {
  /** @param {{ voiceId: string, connect?: (url: string) => WebSocket }} o */
  constructor(o) {
    super();
    this.apiKey = extra('ELEVENLABS_API_KEY');
    if (!this.apiKey) throw new Error('ELEVENLABS_API_KEY tanımlı değil');
    this.voiceId = o.voiceId;
    this.open = o.connect ?? ((url) => new WebSocket(url));
    this.ws = null;
    this.opened = false;
    this.finished = false;
    this.aborted = false;
    /** @type {object[]} */
    this.pending = [];
  }

  async start() {
    const model = extra('ELEVENLABS_VOICE_CHAT_MODEL', 'eleven_flash_v2_5');
    this.ws = this.open(
      `wss://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(this.voiceId)}/stream-input`
        + `?model_id=${model}&output_format=pcm_24000&auto_mode=false&inactivity_timeout=60`,
    );
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('ElevenLabs bağlantı zaman aşımı')), 8000);
      this.ws.once('open', () => { clearTimeout(t); resolve(); });
      this.ws.once('error', (e) => { clearTimeout(t); reject(e); });
    });
    if (this.aborted) { this.ws.close(); return; }
    this.ws.on('message', (raw) => {
      let m;
      try { m = JSON.parse(raw.toString()); } catch { return; }
      if (m.audio && !this.aborted) {
        const pcm = Buffer.from(m.audio, 'base64');
        if (pcm.length) this.emit('audio', pcm);
      }
      if (m.isFinal) this.emit('done');
      if (m.error && !this.aborted) this.emit('error', new Error(String(m.error)));
    });
    this.ws.on('error', (e) => { if (!this.aborted) this.emit('error', e); });
    this.ws.on('close', () => { if (!this.aborted) this.emit('done'); });
    this.#send({
      text: ' ',
      xi_api_key: this.apiKey,
      voice_settings: { stability: 0.5, similarity_boost: 0.82, style: 0.18, use_speaker_boost: true },
      // İlk parça küçük: ilk ses çok çabuk gelsin
      generation_config: { chunk_length_schedule: [50, 120, 220, 350] },
    });
    this.opened = true;
    for (const p of this.pending) this.#send(p);
    this.pending = [];
  }

  /** @param {string} text */
  sendText(text) {
    if (this.aborted || this.finished || !text) return;
    this.#queue({ text });
  }

  finish() {
    if (this.aborted || this.finished) return;
    this.finished = true;
    this.#queue({ text: '' });
  }

  abort() {
    this.aborted = true;
    this.pending = [];
    try { this.ws?.close(); } catch { /* yok say */ }
    this.removeAllListeners();
  }

  #queue(p) { if (this.opened) this.#send(p); else this.pending.push(p); }

  #send(obj) {
    if (this.ws?.readyState !== WebSocket.OPEN) return;
    try { this.ws.send(JSON.stringify(obj)); } catch { /* yok say */ }
  }
}

module.exports = { ElevenStream };
