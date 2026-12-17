'use strict';

const { createHash } = require('node:crypto');
const { extra } = require('../../config/env');

/**
 * Uygulamadaki ses adı → ElevenLabs Voice ID. .env'de ELEVENLABS_VOICE_<AD> ile değiştirilebilir
 * (ör. ELEVENLABS_VOICE_NOVA=...). Varsayılanlar ElevenLabs'in hazır sesleri.
 */
const DEFAULT_VOICES = {
  nova: '21m00Tcm4TlvDq8ikWAM', // Rachel — sıcak, kadın
  atlas: 'pNInz6obpgDQGcFmaJgB', // Adam — derin, erkek
  lyra: 'MF3mGyEYCl7XYWbV9V6O', // Elli — enerjik, kadın
  orion: 'iP95p4xoKVk53GoZ742B', // Chris — doğal, rahat, daha genç erkek (Atlas'tan belirgin farklı)
  echo: 'SAz9YHcvj6GT2YYXdXww', // River — nötr
};

const voiceIdOf = (id) => extra(`ELEVENLABS_VOICE_${id.toUpperCase()}`, DEFAULT_VOICES[id] ?? DEFAULT_VOICES.nova);

/**
 * Metni sese çevirir, MP3'ü depoya koyar, adresini döner. Aynı ses + metin tekrar üretilmez (anahtar = özet).
 * @param {{ storage: import('../../core/storage').Storage, fetch?: typeof fetch }} deps
 */
function createSpeech({ storage, fetch: f = fetch }) {
  return {
    get enabled() {
      return extra('ELEVENLABS_API_KEY') !== '';
    },
    /** @param {string} voice @param {string} text */
    async synthesize(voice, text) {
      const key = extra('ELEVENLABS_API_KEY');
      if (!key) throw new Error('ELEVENLABS_API_KEY tanımlı değil');
      const voiceId = voiceIdOf(voice);
      const model = extra('ELEVENLABS_MODEL', 'eleven_multilingual_v2');
      const hash = createHash('sha256').update(`${voiceId}|${model}|${text}`).digest('hex').slice(0, 32);
      const r = await f(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`, {
        method: 'POST',
        headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
        body: JSON.stringify({ text, model_id: model }),
        signal: AbortSignal.timeout(60_000),
      });
      if (!r.ok) {
        const detail = (await r.text().catch(() => '')).slice(0, 300);
        throw new Error(`ElevenLabs hatası (HTTP ${r.status}, ses ${voice}): ${detail}`);
      }
      const body = Buffer.from(await r.arrayBuffer());
      return storage.put(`speech/${hash}.mp3`, body, 'audio/mpeg');
    },
    /**
     * Ses kaydını yazıya çevirir (ElevenLabs Scribe).
     * @param {Buffer} audio @param {string} [language] 2 harf (tr, en…) — boşsa otomatik
     */
    async transcribe(audio, language) {
      const key = extra('ELEVENLABS_API_KEY');
      if (!key) throw new Error('ELEVENLABS_API_KEY tanımlı değil');
      const form = new FormData();
      form.append('model_id', extra('ELEVENLABS_STT_MODEL', 'scribe_v1'));
      if (language) form.append('language_code', language);
      form.append('tag_audio_events', 'false');
      form.append('file', new Blob([audio], { type: 'audio/mp4' }), 'speech.m4a');
      const r = await f('https://api.elevenlabs.io/v1/speech-to-text', {
        method: 'POST',
        headers: { 'xi-api-key': key },
        body: form,
        signal: AbortSignal.timeout(60_000),
      });
      if (!r.ok) {
        const detail = (await r.text().catch(() => '')).slice(0, 300);
        throw new Error(`ElevenLabs STT hatası (HTTP ${r.status}): ${detail}`);
      }
      const json = await r.json();
      return String(json.text ?? '').trim();
    },
  };
}

module.exports = { createSpeech, DEFAULT_VOICES, voiceIdOf };
