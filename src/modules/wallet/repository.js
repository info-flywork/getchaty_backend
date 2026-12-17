'use strict';

/**
 * Yalnızca SQL (token_wallets, token_ledger, billing_products + şablonun purchases tablosu).
 * Kullanıcıya ait her sorgu user_id ile filtrelenir; değerler parametreli (?).
 * `conn` verilirse sorgu o transaction içinde çalışır.
 * @param {import('../../config/db').Db} db
 */
function createWalletRepository(db) {
  return {
    /** Cüzdan satırı yoksa oluşturur (eşzamanlı çağrılarda güvenli). */
    ensureWallet(userId, conn) {
      return db.run('INSERT IGNORE INTO token_wallets (user_id) VALUES (?)', [userId], conn);
    },

    /** Cüzdanı kilitleyerek okur (SELECT … FOR UPDATE) — yalnızca transaction içinde. */
    lockWallet(userId, conn) {
      return db.one(
        `SELECT free_balance, DATE_FORMAT(free_refilled_on, '%Y-%m-%d') AS refilled_on, plan_balance, plan_period_key,
                purchased_balance, last_restore_at
         FROM token_wallets WHERE user_id = ? FOR UPDATE`,
        [userId],
        conn,
      );
    },

    /** @param {{ free: number, refilledOn: string, plan: number, planKey: string | null, purchased: number }} w */
    saveWallet(userId, w, conn) {
      return db.run(
        'UPDATE token_wallets SET free_balance = ?, free_refilled_on = ?, plan_balance = ?, plan_period_key = ?, purchased_balance = ? WHERE user_id = ?',
        [w.free, w.refilledOn, w.plan, w.planKey, w.purchased, userId],
        conn,
      );
    },

    /** Satın alınan token ekler (cüzdan yoksa oluşturur) ve defter satırı yazar. */
    async addPurchased(userId, amount, reason, refId, conn) {
      await db.run(
        `INSERT INTO token_wallets (user_id, purchased_balance) VALUES (?, ?)
         ON DUPLICATE KEY UPDATE purchased_balance = purchased_balance + VALUES(purchased_balance)`,
        [userId, amount],
        conn,
      );
      await this.addLedger(userId, amount, reason, refId, conn);
    },

    addLedger(userId, delta, reason, refId, conn) {
      return db.run('INSERT INTO token_ledger (user_id, delta, reason, ref_id) VALUES (?, ?, ?, ?)', [userId, delta, reason, refId ?? null], conn);
    },

    /** Bugün (UTC) yazılmış ücretsiz (delta 0) mesaj sayısı — Pro günlük sınırı. @param {Date} since */
    async countFreeSince(userId, since, conn) {
      const row = await db.one('SELECT COUNT(*) AS n FROM token_ledger WHERE user_id = ? AND delta = 0 AND created_at >= ?', [userId, since], conn);
      return Number(row?.n ?? 0);
    },

    /** Canlı sesli sohbet: `since`'ten beri kullanılan saniye @param {string} userId @param {Date} since */
    async voiceSecondsSince(userId, since) {
      const row = await db.one('SELECT COALESCE(SUM(seconds), 0) AS s FROM voice_usage WHERE user_id = ? AND created_at >= ?', [userId, since]);
      return Number(row?.s ?? 0);
    },

    /** @param {string} userId @param {number} seconds */
    addVoiceUsage(userId, seconds) {
      return db.run('INSERT INTO voice_usage (user_id, seconds) VALUES (?, ?)', [userId, seconds]);
    },

    /** Ücretsiz kota kullanımı: `since` verilirse o andan beri, yoksa tümü @param {Date | null} since */
    async countFreeUsage(userId, kind, since, conn) {
      const row = since
        ? await db.one('SELECT COUNT(*) AS n FROM free_usage WHERE user_id = ? AND kind = ? AND created_at >= ?', [userId, kind, since], conn)
        : await db.one('SELECT COUNT(*) AS n FROM free_usage WHERE user_id = ? AND kind = ?', [userId, kind], conn);
      return Number(row?.n ?? 0);
    },

    /** @param {number} n kaç hak */
    addFreeUsage(userId, kind, refId, n, conn) {
      const rows = Array.from({ length: n }, () => [userId, kind, refId]);
      return db.run('INSERT INTO free_usage (user_id, kind, ref_id) VALUES ?', [rows], conn);
    },

    /** İş başarısız: o işe ait kota kullanımlarını geri verir */
    releaseFreeUsage(userId, refId, conn) {
      return db.run('DELETE FROM free_usage WHERE user_id = ? AND ref_id = ?', [userId, refId], conn);
    },

    markRestore(userId) {
      return db.run(
        'INSERT INTO token_wallets (user_id, last_restore_at) VALUES (?, UTC_TIMESTAMP(3)) ON DUPLICATE KEY UPDATE last_restore_at = UTC_TIMESTAMP(3)',
        [userId],
      );
    },

    /** Son satın almalar (başlık için ürün JOIN'i — N+1 yok). */
    recentPurchases(userId, limit = 20) {
      return db.query(
        `SELECT p.id, p.product_id, p.store, p.created_at, b.title_i18n, b.token_amount
         FROM purchases p LEFT JOIN billing_products b ON b.id = p.product_id
         WHERE p.user_id = ? ORDER BY p.created_at DESC LIMIT ?`,
        [userId, limit],
      );
    },

    activeProducts() {
      return db.query(
        `SELECT id, kind, title_i18n, token_amount, trial_days, savings_percent, ref_price_value, ref_currency
         FROM billing_products WHERE is_active = 1 ORDER BY sort_order ASC`,
      );
    },

    findProduct(id) {
      return db.one('SELECT id FROM billing_products WHERE id = ? AND is_active = 1', [id]);
    },
  };
}

module.exports = { createWalletRepository };
