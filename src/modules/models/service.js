'use strict';

const { AppError, forbidden } = require('../../core/errors');
const { createModelsRepository } = require('./repository');
const { createGateway } = require('./gateway');

/** Cevap metni üst sınırı (API10) */
const MAX_REPLY_CHARS = 32_000;

/** tagline: user.locale → en → tr */
function pickText(i18n, locale) {
  const m = i18n && typeof i18n === 'object' ? i18n : {};
  return m[locale] ?? m.en ?? m.tr ?? '';
}

/**
 * Yapay zekâ model kataloğu + tüm modüllerin kullandığı yapay zekâ geçidi (gateway.js).
 * register.js `deps.models` olarak kaydeder.
 * @param {import('../../container').Container} deps
 */
function createService(deps) {
  const repo = createModelsRepository(deps.db);
  const gateway = createGateway(deps, { maxReplyChars: MAX_REPLY_CHARS });

  return {
    /** GET /models — etkin katalog, tagline kullanıcının dilinde; liste kullanıcıdan bağımsız → dil başına önbellek
     * @param {any} user */
    async listModels(user) {
      const locale = String(user?.locale || 'en').slice(0, 2).toLowerCase();
      return deps.cache.wrap(`models:${locale}`, 300, async () => {
        const rows = await repo.listActive();
        return {
          items: rows.map((r) => ({
            id: r.id,
            name: r.name,
            provider: r.provider,
            tagline: pickText(r.tagline_i18n, locale),
            tier: r.tier,
            capabilities: r.capabilities ?? [],
            token_cost: r.token_cost,
            is_featured: Boolean(r.is_featured),
            featured_order: r.featured_order ?? 0,
            is_quick_pick: Boolean(r.is_quick_pick),
            requires_premium: Boolean(r.requires_premium),
            icon_url: r.icon_url ?? null,
          })),
          next_cursor: null,
        };
      }, ['models']);
    },

    /** Model satırı; yoksa ya da etkin değilse 422 MODEL_UNAVAILABLE
     * @param {string} modelId */
    async resolve(modelId) {
      const row = await repo.find(String(modelId));
      if (!row || !row.is_active) throw new AppError(422, 'MODEL_UNAVAILABLE', 'Bu model şu an kullanılamıyor');
      return row;
    },

    /** requires_premium ise kullanıcı premium olmalı (403 PREMIUM_REQUIRED)
     * @param {any} user @param {{ requires_premium: any }} model */
    async assertUsable(user, model) {
      if (model.requires_premium && !(await deps.entitlements.isActive(user.id))) {
        throw forbidden('Bu model Premium üyelik gerektirir', 'PREMIUM_REQUIRED');
      }
    },

    chat: gateway.chat,
    image: gateway.image,
    video: gateway.video,
    transcribe: gateway.transcribe,
    moderate: gateway.moderate,
  };
}

module.exports = { createService, pickText, MAX_REPLY_CHARS };
