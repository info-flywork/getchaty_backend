'use strict';

const WebSocket = require('ws');
const EventEmitter = require('node:events');
const { extra } = require('../../config/env');

/**
 * OpenAI Realtime oturumu (bağlantı başına). Yalnız şunlar için kullanılır:
 * konuşmanın bitişini algılama (sunucu VAD), sesi yazıya çevirme ve cevabı
 * metin olarak akıtma. Ses ElevenLabs'ten (seçili ses) gelir.
 * Olaylar: ready, speech_started, user_transcript({ text }), text_delta({ delta }),
 * text_done, response_done, error(err), closed.
 */
class RealtimeSession extends EventEmitter {
  /** @param {{ instructions: string, model?: string, connect?: (url: string, opts: object) => WebSocket }} o */
  constructor(o) {
    super();
    this.apiKey = extra('OPENAI_API_KEY');
    if (!this.apiKey) throw new Error('OPENAI_API_KEY tanımlı değil');
    this.instructions = o.instructions;
    this.model = o.model || extra('OPENAI_REALTIME_MODEL', 'gpt-realtime-mini');
    this.open = o.connect ?? ((url, opts) => new WebSocket(url, opts));
    this.ws = null;
    this.ready = false;
    this.closed = false;
    this.responseId = null;
  }

  async connect() {
    this.ws = this.open(`wss://api.openai.com/v1/realtime?model=${encodeURIComponent(this.model)}`, {
      headers: { Authorization: `Bearer ${this.apiKey}` },
    });
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('OpenAI bağlantı zaman aşımı')), 10_000);
      this.ws.once('open', () => { clearTimeout(t); resolve(); });
      this.ws.once('error', (e) => { clearTimeout(t); reject(e); });
    });
    this.ws.on('message', (raw) => this.#onMessage(raw));
    this.ws.on('error', (e) => this.emit('error', e));
    this.ws.on('close', (code, reason) => { this.closeInfo = `${code} ${reason}`; this.closed = true; this.ready = false; this.emit('closed'); });
    this.#send({
      type: 'session.update',
      session: {
        type: 'realtime',
        instructions: this.instructions,
        output_modalities: ['text'],
        audio: {
          input: {
            format: { type: 'audio/pcm', rate: 24000 },
            noise_reduction: { type: 'near_field' },
            transcription: { model: extra('OPENAI_TRANSCRIBE_MODEL', 'gpt-4o-mini-transcribe') },
            turn_detection: {
              type: 'server_vad',
              threshold: 0.45,
              // Sözün başı kırpılmasın: algılamadan önceki 0,5 sn de alınır
              prefix_padding_ms: 500,
              silence_duration_ms: 650,
              // Cevabı biz başlatırız (yankı / boş metin kontrolünden sonra)
              create_response: false,
              interrupt_response: false,
            },
          },
        },
      },
    });
    // session.updated gelmezse de devam et
    setTimeout(() => this.#markReady(), 6000).unref?.();
  }

  #markReady() {
    if (this.ready || this.closed) return;
    this.ready = true;
    this.emit('ready');
  }

  #onMessage(raw) {
    let e;
    try { e = JSON.parse(raw.toString()); } catch { return; }
    switch (e.type) {
      case 'session.updated': this.#markReady(); break;
      case 'input_audio_buffer.speech_started': this.emit('speech_started'); break;
      case 'conversation.item.input_audio_transcription.completed':
        this.emit('user_transcript', { text: String(e.transcript ?? '').trim() });
        break;
      case 'conversation.item.input_audio_transcription.failed':
        this.emit('user_transcript', { text: '' });
        break;
      case 'response.created': this.responseId = e.response?.id ?? null; break;
      case 'response.text.delta':
      case 'response.output_text.delta':
        if (e.delta) this.emit('text_delta', { delta: e.delta });
        break;
      case 'response.text.done':
      case 'response.output_text.done':
        this.emit('text_done');
        break;
      case 'response.done':
      case 'response.cancelled':
        this.responseId = null;
        this.emit('response_done');
        break;
      case 'error': {
        const code = e.error?.code;
        if (code === 'response_cancel_not_active') { this.responseId = null; break; }
        if (code === 'invalid_value' && String(e.error?.param ?? '').startsWith('audio')) {
          this.#send({ type: 'input_audio_buffer.clear' });
          break;
        }
        this.emit('error', new Error(`OpenAI: ${code ?? ''} ${e.error?.message ?? ''}`));
        break;
      }
      default: break;
    }
  }

  /** @param {Buffer} pcm PCM16 24 kHz mono */
  appendAudio(pcm) {
    if (!this.ready || this.closed || !pcm.length || pcm.length % 2) return;
    this.#send({ type: 'input_audio_buffer.append', audio: pcm.toString('base64') });
  }

  /** Kullanıcının kamera karesi (JPEG, base64) — sıradaki cevap görsün. @param {string} jpegBase64 */
  addImage(jpegBase64) {
    this.#send({
      type: 'conversation.item.create',
      item: {
        type: 'message',
        role: 'user',
        content: [{ type: 'input_image', image_url: `data:image/jpeg;base64,${jpegBase64}` }],
      },
    });
  }

  clearAudio() { this.#send({ type: 'input_audio_buffer.clear' }); }

  createResponse() { this.#send({ type: 'response.create', response: {} }); }

  cancelResponse() { if (this.responseId) this.#send({ type: 'response.cancel' }); }

  close() {
    this.closed = true;
    this.ready = false;
    try { this.ws?.close(); } catch { /* yok say */ }
    this.removeAllListeners();
  }

  #send(obj) {
    if (this.ws?.readyState !== WebSocket.OPEN) return;
    try { this.ws.send(JSON.stringify(obj)); } catch { /* yok say */ }
  }
}

module.exports = { RealtimeSession };
