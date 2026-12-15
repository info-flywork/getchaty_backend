'use strict';

/**
 * Yalnızca SQL (ai_models). Katalog kullanıcıdan bağımsızdır; değerler parametreli (?).
 * @param {import('../../config/db').Db} db
 */
function createModelsRepository(db) {
  return {
    /** Etkin modellerin tamamı (~20 satır, sabit) — yalnızca cevabın çizdiği sütunlar */
    listActive() {
      return db.query(
        `SELECT id, name, provider, tagline_i18n, tier, capabilities, token_cost, is_featured, featured_order,
                is_quick_pick, requires_premium, icon_url
         FROM ai_models WHERE is_active = 1 ORDER BY sort_order ASC, id ASC`,
      );
    },

    /** @param {string} id → iç alanlarla birlikte (etkin olmayan da döner; servis karar verir) */
    find(id) {
      return db.one(
        'SELECT id, name, provider, tier, token_cost, requires_premium, upstream_model, capabilities, is_active FROM ai_models WHERE id = ?',
        [id],
      );
    },
  };
}

module.exports = { createModelsRepository };
