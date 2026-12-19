'use strict';

const { randomUUID } = require('node:crypto');
const { AppError } = require('../../core/errors');
const { matchBlocklist } = require('./blocklist');

/** 24 saatte bu kadar engel → 24 saat üretim askısı; 30 günde bu kadar → 30 gün */
const SHORT_LIMIT = 3;
const LONG_LIMIT = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Kullanıcıya giden mesajlar (istemci dili; bilinmeyen dil İngilizce) */
const MESSAGES = {
  blocked: {
    tr: 'Bu istek içerik kurallarımıza aykırı olduğu için engellendi. Lütfen farklı bir istek deneyin.',
    en: 'This request was blocked because it violates our content guidelines. Please try a different request.',
  },
  output: {
    tr: 'Üretilen içerik güvenlik denetiminden geçemedi ve silindi. Harcanan hak iade edildi.',
    en: 'The generated content did not pass our safety check and was discarded. Your credit was refunded.',
  },
  suspended: {
    tr: 'Tekrarlanan kural ihlalleri nedeniyle içerik üretimi geçici olarak durduruldu.',
    en: 'Content generation is temporarily paused due to repeated guideline violations.',
  },
};
/** @param {keyof typeof MESSAGES} key @param {string | undefined} locale */
const msg = (key, locale) => (String(locale || 'en').toLowerCase().startsWith('tr') ? MESSAGES[key].tr : MESSAGES[key].en);

/**
 * İçerik güvenliği (App Store 1.2): istem ve görsel denetimi (üretimden önce + sonra), ihlal kaydı, askıya alma,
 * kullanıcı raporları. register.js `deps.moderation` olarak kaydeder.
 * Katmanlar: (1) yasaklı kalıp listesi, (2) görsel anlayan sınıflandırıcı model, (3) üretim modelinin kendi filtresi.
 * Sınıflandırıcıya ulaşılamazsa istem/görsel geçer (1. ve 3. katman yine çalışır) ve olay günlüğe yazılır.
 * @param {import('../../container').Container} deps
 */
function createService(deps) {
  const { db, logger } = deps;

  /** @param {{ id: string, locale?: string }} user @param {{ stage: string, tool: string, source: string, category: string, excerpt?: string }} e */
  async function recordViolation(user, e) {
    await db.run('INSERT INTO moderation_events (id, user_id, stage, tool, source, category, excerpt) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [randomUUID(), user.id, e.stage, e.tool, e.source, e.category, e.excerpt ? String(e.excerpt).slice(0, 300) : null]);
    const counts = await db.one(
      `SELECT SUM(created_at > UTC_TIMESTAMP(3) - INTERVAL 1 DAY) AS day, COUNT(*) AS month
         FROM moderation_events WHERE user_id = ? AND created_at > UTC_TIMESTAMP(3) - INTERVAL 30 DAY`, [user.id]);
    const day = Number(counts?.day ?? 0);
    const month = Number(counts?.month ?? 0);
    const ms = month >= LONG_LIMIT ? 30 * DAY_MS : day >= SHORT_LIMIT ? DAY_MS : 0;
    if (ms) {
      const until = new Date(Date.now() + ms);
      await db.run(
        `INSERT INTO generation_suspensions (user_id, until_at, reason) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE until_at = GREATEST(until_at, VALUES(until_at)), reason = VALUES(reason)`,
        [user.id, until, month >= LONG_LIMIT ? 'repeated_30d' : 'repeated_24h']);
      logger.warn('moderation_suspend', { userId: user.id, day, month });
    }
  }

  /** Sınıflandırıcı; hata / anlaşılmayan cevap → null (geçer, günlüğe yazılır) */
  async function classify(/** @type {{ text?: string, imageUrl?: string, purpose: string }} */ o) {
    if (!deps.models?.moderate) return null;
    try {
      return await deps.models.moderate(o);
    } catch (err) {
      logger.warn('moderation_classifier_unavailable', { err: String(err) });
      return null;
    }
  }

  const blocked = (/** @type {string} */ code, /** @type {string} */ message, /** @type {string} */ category) =>
    new AppError(422, code, message, { category });

  return {
    /** Üretim askısı var mı (token harcanmadan önce) @param {{ id: string, locale?: string }} user */
    async assertCanGenerate(user) {
      const row = await db.one('SELECT until_at FROM generation_suspensions WHERE user_id = ? AND until_at > UTC_TIMESTAMP(3)', [user.id]);
      if (row) throw new AppError(403, 'GENERATION_SUSPENDED', msg('suspended', user.locale), { until: new Date(row.until_at).toISOString() });
    },

    /**
     * Üretimden ÖNCE: istem metni + (varsa) kullanıcının yüklediği görsel. Engellenirse 422 CONTENT_BLOCKED.
     * @param {{ id: string, locale?: string }} user @param {{ tool: string, prompt?: string, imageUrl?: string | null, userText?: boolean }} o
     * userText=false: istem uygulamanın sabit şablonudur (dönüştürme stili) → yalnız görsel denetlenir
     */
    async checkInput(user, { tool, prompt, imageUrl, userText = true }) {
      await this.assertCanGenerate(user);
      if (userText && prompt) {
        const hit = matchBlocklist(prompt);
        if (hit) {
          await recordViolation(user, { stage: 'prompt', tool, source: 'blocklist', category: hit.category, excerpt: prompt });
          throw blocked('CONTENT_BLOCKED', msg('blocked', user.locale), hit.category);
        }
      }
      if (!(userText && prompt) && !imageUrl) return;
      const verdict = await classify({
        text: userText ? prompt : undefined,
        imageUrl: imageUrl ?? undefined,
        purpose: imageUrl
          ? `user request for ${tool}; the image is a photo the user uploaded to be edited/animated (block if it is explicit, or if the request would sexualize or intimately edit a real person)`
          : `user prompt for ${tool}`,
      });
      if (verdict && !verdict.allowed) {
        await recordViolation(user, { stage: imageUrl ? 'input_image' : 'prompt', tool, source: 'classifier', category: verdict.category, excerpt: prompt });
        throw blocked('CONTENT_BLOCKED', msg('blocked', user.locale), verdict.category);
      }
    },

    /**
     * Üretimden SONRA: çıktı görseli (data URL ya da https). Engellenirse 422 CONTENT_BLOCKED_OUTPUT (iş başarısız → iade).
     * @param {{ id: string, locale?: string }} user @param {{ tool: string, prompt?: string, imageUrl: string }} o
     */
    async checkOutput(user, { tool, prompt, imageUrl }) {
      const verdict = await classify({ imageUrl, purpose: `AI-generated output of ${tool}; prompt was: ${String(prompt ?? '').slice(0, 500)}` });
      if (verdict && !verdict.allowed) {
        await recordViolation(user, { stage: 'output', tool, source: 'classifier', category: verdict.category, excerpt: prompt });
        throw blocked('CONTENT_BLOCKED_OUTPUT', msg('output', user.locale), verdict.category);
      }
    },

    /**
     * POST /reports — üretilen içerik / sohbet mesajı / paylaşım sayfası raporu. Paylaşım raporu bağlantıyı hemen kapatır;
     * diğerleri 24 saat içinde incelenir (status=open).
     * @param {{ id: string } | null} user @param {{ target_type: string, target_id: string, reason: string, note?: string | null }} input
     */
    async createReport(user, input) {
      const id = randomUUID();
      await db.run('INSERT INTO content_reports (id, reporter_id, target_type, target_id, reason, note) VALUES (?, ?, ?, ?, ?, ?)',
        [id, user?.id ?? null, input.target_type, input.target_id, input.reason, input.note ?? null]);
      if (input.target_type === 'share') {
        const a = await db.run('UPDATE chats SET share_token = NULL WHERE share_token = ?', [input.target_id]);
        const b = await db.run('UPDATE projects SET share_token = NULL WHERE share_token = ?', [input.target_id]);
        if (Number(a?.affectedRows ?? 0) + Number(b?.affectedRows ?? 0) > 0) {
          await db.run("UPDATE content_reports SET status = 'actioned' WHERE id = ?", [id]);
        }
      }
      logger.warn('content_report', { id, type: input.target_type, reason: input.reason });
      return { id, status: 'received' };
    },
  };
}

module.exports = { createService };
