'use strict';

const { randomInt } = require('node:crypto');
const { isDuplicate } = require('../../config/db');

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567';
/** bump() için izin listesi (BE-11: sütun adı metne yalnızca buradan girer) */
const COUNTERS = new Set(['chat_count', 'image_count', 'assistant_count']);
/** @type {Record<string, string>} */
const NOTIF_COLUMNS = { enabled: 'notif_enabled', reply_ready: 'notif_reply_ready', image_done: 'notif_image_done', low_tokens: 'notif_low_tokens', news_campaigns: 'notif_news_campaigns' };

/** base32 (küçük harf) 8 karakterlik davet kodu */
function newInviteCode() {
  return Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
}

/**
 * Yalnızca SQL (user_profiles, user_interests). Kullanıcıya ait her sorgu user_id ile filtrelenir; değerler parametreli (?).
 * @param {import('../../config/db').Db} db
 */
function createProfileRepository(db) {
  const repo = {
    /** users + user_profiles + media tek sorguda (profil satırı yoksa profil sütunları null)
     * @param {string} userId */
    one(userId) {
      return db.one(
        `SELECT u.id, u.display_name, u.email, u.photo_url, u.auth_provider, u.locale,
                p.user_id AS profile_id, p.avatar_media_id, p.pending_email, p.invite_code,
                p.chat_count, p.image_count, p.assistant_count,
                m.path_full AS avatar_full, m.path_thumb AS avatar_thumb
         FROM users u
         LEFT JOIN user_profiles p ON p.user_id = u.id
         LEFT JOIN media m ON m.id = p.avatar_media_id
         WHERE u.id = ?`,
        [userId],
      );
    },

    /** Profil satırı yoksa oluşturur (davet kodu çakışırsa yeniden dener)
     * @param {string} userId @param {import('mysql2/promise').PoolConnection} [conn] */
    async ensure(userId, conn) {
      const sql = 'INSERT INTO user_profiles (user_id, invite_code) VALUES (?, ?) ON DUPLICATE KEY UPDATE user_id = user_id';
      for (let i = 0; i < 5; i += 1) {
        try {
          if (conn) await conn.query(sql, [userId, newInviteCode()]);
          else await db.run(sql, [userId, newInviteCode()]);
          return;
        } catch (err) {
          if (!isDuplicate(err)) throw err;
        }
      }
      throw new Error('Davet kodu üretilemedi');
    },

    /** @param {string} userId */
    notifications(userId) {
      return db.one(
        'SELECT notif_enabled, notif_reply_ready, notif_image_done, notif_low_tokens, notif_news_campaigns FROM user_profiles WHERE user_id = ?',
        [userId],
      );
    },

    /** @param {string} userId @param {Record<string, boolean>} patch */
    async setNotifications(userId, patch) {
      const keys = Object.keys(patch).filter((k) => k in NOTIF_COLUMNS);
      if (!keys.length) return;
      await db.run(`UPDATE user_profiles SET ${keys.map((k) => `${NOTIF_COLUMNS[k]} = ?`).join(', ')} WHERE user_id = ?`,
        [...keys.map((k) => (patch[k] ? 1 : 0)), userId]);
    },

    /** @param {string} userId @param {{ display_name?: string, locale?: string, auth_provider?: string, email?: string }} f */
    async updateUser(userId, f) {
      /** @type {string[]} */
      const sets = [];
      /** @type {any[]} */
      const vals = [];
      if (f.display_name !== undefined) { sets.push('display_name = ?'); vals.push(f.display_name); }
      if (f.locale !== undefined) { sets.push('locale = ?'); vals.push(f.locale); }
      if (f.auth_provider !== undefined) { sets.push('auth_provider = ?'); vals.push(f.auth_provider); }
      if (f.email !== undefined) { sets.push('email = ?'); vals.push(f.email); }
      if (!sets.length) return;
      await db.run(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`, [...vals, userId]);
    },

    /** @param {string} userId @param {{ avatar_media_id?: string | null, pending_email?: string }} f */
    async updateProfile(userId, f) {
      /** @type {string[]} */
      const sets = [];
      /** @type {any[]} */
      const vals = [];
      if (f.avatar_media_id !== undefined) { sets.push('avatar_media_id = ?'); vals.push(f.avatar_media_id); }
      if (f.pending_email !== undefined) { sets.push('pending_email = ?'); vals.push(f.pending_email); }
      if (!sets.length) return;
      await db.run(`UPDATE user_profiles SET ${sets.join(', ')} WHERE user_id = ?`, [...vals, userId]);
    },

    /** İlgi alanlarını tek transaction'da tamamen değiştirir
     * @param {string} userId @param {string[]} interests */
    replaceInterests(userId, interests) {
      return db.tx(async (conn) => {
        await conn.query('DELETE FROM user_interests WHERE user_id = ?', [userId]);
        if (interests.length) await conn.query('INSERT INTO user_interests (user_id, interest) VALUES ?', [interests.map((i) => [userId, i])]);
      });
    },

    /** Sayaç (BE-26): satır yoksa oluşturur; alt sınır 0. conn verilirse çağıranın transaction'ında
     * @param {string} userId @param {string} column @param {number} delta @param {import('mysql2/promise').PoolConnection} [conn] */
    async bump(userId, column, delta, conn) {
      if (!COUNTERS.has(column)) throw new Error(`Geçersiz sayaç: ${column}`);
      await repo.ensure(userId, conn);
      const sql = `UPDATE user_profiles SET ${column} = GREATEST(${column} + ?, 0) WHERE user_id = ?`;
      if (conn) await conn.query(sql, [delta, userId]);
      else await db.run(sql, [delta, userId]);
    },
  };
  return repo;
}

module.exports = { createProfileRepository };
