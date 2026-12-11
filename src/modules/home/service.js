'use strict';

const { createHash } = require('node:crypto');
const { FREE_DAILY_TOKENS } = require('../wallet/service');
const { COVER_TOKEN_COST } = require('../assistants/service');

/** Medya araçlarının token maliyetleri (tasarım: görsel 4, dönüştürme 4, video 20/5 sn, YouTube 2, analiz 3, çeviri 5, kapak 2) */
const COSTS = {
  image: 4, transform: 4, video_per_5s: 20, youtube: 2, file_analysis: 3, file_translation: 5, cover: COVER_TOKEN_COST,
};

/**
 * Ekran uçları (E1): uygulama açılışı (GET /me/bootstrap) ve ana ekran (GET /home) tek istekte.
 * Kendi tablosu yok; diğer servisleri paralel çağırıp birleştirir. register.js `deps.home` olarak kaydeder.
 * @param {import('../../container').Container} deps
 */
function createService(deps) {
  // getMe cüzdan transaction'ı açar ve içinde havuzdan ikinci bağlantı ister; eşzamanlı çok istek havuzu tüketip kilitlenir
  // → aynı anda en çok 3 getMe (havuz 10)
  let active = 0;
  /** @type {Array<() => void>} */
  const waiting = [];
  /** @param {any} user */
  async function getMeLimited(user) {
    if (active >= 3) await new Promise((ok) => waiting.push(() => ok(undefined)));
    active += 1;
    try {
      return await deps.profile.getMe(user);
    } finally {
      active -= 1;
      waiting.shift()?.();
    }
  }

  /** Model kataloğu parmak izi: istemci katalog değişince yeniden çeker @param {any[]} items */
  const etagOf = (items) => createHash('sha1')
    .update(items.map((m) => `${m.id}:${m.token_cost}:${m.is_featured}:${m.featured_order}`).join('|'))
    .digest('hex').slice(0, 16);

  return {
    /** GET /me/bootstrap — profil + haklar + katalog parmak izi paralel
     * @param {any} user */
    async getMeBootstrap(user) {
      const [me, ents, models] = await Promise.all([
        getMeLimited(user),
        deps.entitlements.list(user.id),
        deps.models.listModels(user),
      ]);
      const renews = ents.map((e) => (e.expires_at ? new Date(e.expires_at).getTime() : null));
      const renewsAt = ents.length && renews.every((r) => r !== null) ? new Date(Math.max(.../** @type {number[]} */ (renews))).toISOString() : null;
      const cfg = /** @type {any} */ (deps.config);
      return {
        me,
        billing: { plan: me.plan, token_balance: me.token_balance, renews_at: renewsAt },
        entitlements: [...new Set(ents.map((e) => String(e.entitlement)))],
        config: {
          free_daily_tokens: FREE_DAILY_TOKENS,
          costs: COSTS,
          max_upload_mb: Number(cfg.MEDIA_MAX_MB ?? 10),
          min_supported_build: Number(cfg.MIN_SUPPORTED_BUILD ?? 0),
        },
        models_etag: etagOf(models.items),
      };
    },

    /** GET /home — profil özeti + öne çıkan modeller + asistanlar + son sohbetler + şablonlar
     * @param {any} user */
    async getHome(user) {
      const [me, models, assistants, recentChats, templates] = await Promise.all([
        getMeLimited(user),
        deps.models.listModels(user),
        deps.assistants.listAssistants(user),
        deps.chats.recent(user, 10),
        deps.missions.listMissionsTemplates(user, {}),
      ]);
      return {
        me: { token_balance: me.token_balance, plan: me.plan, name: me.name, avatar_thumb_url: me.avatar_thumb_url },
        featured_models: models.items.filter((m) => m.is_featured).sort((a, b) => a.featured_order - b.featured_order),
        assistants: assistants.items.slice(0, 8),
        recent_chats: recentChats,
        mission_templates: templates.items.slice(0, 6),
      };
    },
  };
}

module.exports = { createService };
