'use strict';

const { randomUUID } = require('node:crypto');
const { notFound, forbidden, AppError } = require('../../core/errors');
const { createSpeech } = require('./elevenlabs');
const { createContentRepository } = require('./repository');

/** i18n JSON (sürücü nesne ya da metin dönebilir) → nesne */
const parse = (v) => (typeof v === 'string' ? JSON.parse(v) : v);

/** Dile göre değer: kullanıcı dili, yoksa en, sonra tr */
const pick = (map, lc) => map[lc] ?? map.en ?? map.tr;

/** Dil kodu (2 harf, küçük) — önbellek anahtarı sayısı sınırlı kalsın */
/** Sesli okuma bedeli: her 100 karakter 1 token (ElevenLabs Flash ≈ 0,05 $ / 1000 karakter) */
const speechCost = (text) => Math.max(1, Math.ceil(text.length / 100));
const localeKey = (user) => (/^[a-z]{2}/i.test(user.locale ?? '') ? user.locale.slice(0, 2).toLowerCase() : 'en');

/**
 * Sabit içerik: SSS, FlyWork uygulamaları, sürüm notları, ses listesi; geri bildirim / değerlendirme gönderme.
 * register.js `deps.content` olarak kaydeder.
 * @param {import('../../container').Container} deps
 */
function createService(deps) {
  const repo = createContentRepository(deps.db);
  const ownSpeech = createSpeech({ storage: deps.storage });
  // testler deps.speech ile sahte ses servisi verir (konteyner sonradan ekler: çağrıda çözülür)
  const speechOf = () => deps.speech ?? ownSpeech;

  return {
    /** GET /content/faq — kullanıcının dilinde SSS (önbellekli).
     * @param {any} user */
    getContentFaq(user) {
      const lc = localeKey(user);
      return deps.cache.wrap(`faq:${lc}`, 300, async () => {
        const rows = await repo.faq();
        return { items: rows.map((r) => ({ id: r.id, ...pick(parse(r.i18n), lc) })) };
      }, ['content']);
    },

    /** GET /content/apps — mağaza adresi platforma göre (android → android ?? ios).
     * @param {any} user @param {{ platform?: string }} [input] */
    listContentApps(user, input = {}) {
      const lc = localeKey(user);
      const platform = input.platform === 'android' ? 'android' : 'ios';
      return deps.cache.wrap(`apps:${lc}:${platform}`, 300, async () => {
        const rows = await repo.apps();
        return {
          items: rows.map((r) => ({
            id: r.id,
            name: r.name,
            tagline: pick(parse(r.i18n), lc).tagline,
            icon_url: r.icon_url,
            store_url: platform === 'android' ? (r.store_url_android ?? r.store_url_ios) : r.store_url_ios,
          })),
        };
      }, ['content']);
    },

    /** GET /content/release-notes — en yeni sürüm is_current.
     * @param {any} user */
    listContentReleaseNotes(user) {
      const lc = localeKey(user);
      return deps.cache.wrap(`release-notes:${lc}`, 300, async () => {
        const rows = await repo.releaseNotes();
        return {
          items: rows.map((r, i) => ({
            version: r.version,
            released_at: new Date(r.released_at).toISOString(),
            is_current: i === 0,
            highlights: pick(parse(r.i18n), lc),
          })),
          next_cursor: null,
        };
      }, ['content']);
    },

    /** GET /voices — ses listesi (açıklama kullanıcının dilinde).
     * @param {any} user */
    listVoices(user) {
      const lc = localeKey(user);
      return deps.cache.wrap(`voices:${lc}`, 300, async () => {
        const rows = await repo.voices();
        return {
          items: rows.map((r) => ({
            id: r.id,
            name: r.name,
            description: pick(parse(r.i18n), lc).description,
            // örnek kayıt kullanıcının dilinde (seed:voices üretir); yoksa genel kayıt
            gender: r.gender ?? null,
            preview_url: parse(r.i18n)[lc]?.preview_url ?? r.preview_url ?? null,
          })),
          next_cursor: null,
        };
      }, ['content']);
    },

    /** POST /voices/speech — seçili sesle okunuş (sesli sohbet Pro'ya açık)
     * @param {any} user @param {{ voice_id: string, text: string }} input */
    async createSpeech(user, input) {
      if (!(await deps.entitlements.isActive(user.id))) throw forbidden('Sesli sohbet Pro üyelere açık', 'PREMIUM_REQUIRED');
      const speech = speechOf();
      if (!speech.enabled) throw new AppError(503, 'TTS_UNAVAILABLE', 'Ses servisi yapılandırılmamış');
      const voices = await repo.voices();
      if (!voices.some((v) => v.id === input.voice_id)) throw notFound('Ses bulunamadı');
      const cost = speechCost(input.text);
      const refId = randomUUID();
      await deps.wallet.spend(user, cost, { reason: 'speech', refId });
      try {
        return { url: await speech.synthesize(input.voice_id, input.text) };
      } catch (err) {
        await deps.wallet.refund(user, cost, { reason: 'speech_failed', refId, quotaRef: null });
        throw err;
      }
    },

    /** POST /voices/transcribe — ses kaydı → metin (sesli sohbet Pro'ya açık)
     * @param {any} user @param {{ audio_base64: string, language?: string }} input */
    async transcribe(user, input) {
      if (!(await deps.entitlements.isActive(user.id))) throw forbidden('Sesli sohbet Pro üyelere açık', 'PREMIUM_REQUIRED');
      const speech = speechOf();
      if (!speech.enabled) throw new AppError(503, 'STT_UNAVAILABLE', 'Ses servisi yapılandırılmamış');
      const audio = Buffer.from(input.audio_base64, 'base64');
      return { text: await speech.transcribe(audio, input.language) };
    },

    /** POST /feedback — geri bildirim / değerlendirme kaydı; ekran görüntüsü kullanıcının kendi medyası olmalı.
     * @param {any} user @param {{ kind: string, text: string, screenshot_media_id?: string | null }} input */
    async createFeedback(user, input) {
      if (input.screenshot_media_id && !(await deps.media.owned(user, input.screenshot_media_id))) {
        throw notFound('Medya bulunamadı', 'MEDIA_NOT_FOUND');
      }
      await repo.insertFeedback({
        id: randomUUID(),
        user_id: user.id,
        kind: input.kind,
        text: input.text,
        screenshot_media_id: input.screenshot_media_id ?? null,
        app_locale: String(user.locale ?? 'en').slice(0, 10),
      });
      return null;
    },
  };
}

module.exports = { createService };
