'use strict';

/** Kullanıcı başına en fazla asistan (liste tek sayfa) */
const USER_LIMIT = 50;

/** Liste sütunları (SELECT * yok); starters küçük JSON, cevabın parçası */
const USER_COLS = `a.id, a.name, a.description, a.cover_url, a.cover_thumb_url, a.category, a.instructions, a.model_id,
  a.starters, m.name AS model_name`;

/**
 * Yalnızca SQL (assistants, assistant_files, assistant_cover_presets). Kullanıcıya ait her sorgu user_id ile filtrelenir; değerler parametreli (?).
 * @param {import('../../config/db').Db} db
 */
function createAssistantsRepository(db) {
  return {
    /** Kullanıcının asistanları, yeniden eskiye (indeks: user_id, deleted_at, created_at) @param {string} userId @returns {Promise<any[]>} */
    mine(userId) {
      return db.query(
        `SELECT ${USER_COLS}
         FROM assistants a LEFT JOIN ai_models m ON m.id = a.model_id
         WHERE a.user_id = ? AND a.deleted_at IS NULL
         ORDER BY a.created_at DESC, a.id DESC
         LIMIT ?`,
        [userId, USER_LIMIT],
      );
    },

    /** Tek asistan (kendi) @param {string} userId @param {string} id */
    findMine(userId, id) {
      return db.one(
        `SELECT ${USER_COLS}
         FROM assistants a LEFT JOIN ai_models m ON m.id = a.model_id
         WHERE a.id = ? AND a.user_id = ? AND a.deleted_at IS NULL`,
        [id, userId],
      );
    },

    /**
     * Katalog: ad / açıklama yalnızca istenen dilde çıkarılır (i18n JSON'un tamamı taşınmaz): dil → en → tr (taban).
     * @param {string} locale iki harfli, doğrulanmış @returns {Promise<any[]>}
     */
    catalog(locale) {
      const p = (/** @type {string} */ l, /** @type {string} */ f) => `$."${l}"."${f}"`;
      return db.query(
        `SELECT id, cover_url, cover_thumb_url, category, starters,
           COALESCE(JSON_UNQUOTE(JSON_EXTRACT(i18n, ?)), JSON_UNQUOTE(JSON_EXTRACT(i18n, ?)), name) AS name,
           COALESCE(JSON_UNQUOTE(JSON_EXTRACT(i18n, ?)), JSON_UNQUOTE(JSON_EXTRACT(i18n, ?)), description) AS description
         FROM assistants
         WHERE user_id IS NULL AND deleted_at IS NULL
         ORDER BY sort_order ASC, id ASC`,
        [p(locale, 'name'), p('en', 'name'), p(locale, 'description'), p('en', 'description')],
      );
    },

    /**
     * Bilgi dosyaları — tek toplu sorgu (N+1 yok); küçük resim için görsel dosyaların media satırı
     * @param {string[]} assistantIds @returns {Promise<any[]>}
     */
    filesOf(assistantIds) {
      if (!assistantIds.length) return Promise.resolve([]);
      return db.query(
        `SELECT af.assistant_id, f.id, f.name, f.kind, f.size_bytes, f.page_count, f.duration_ms, f.path, f.mime_type,
                md.path_thumb
         FROM assistant_files af
           JOIN user_files f ON f.id = af.file_id
           LEFT JOIN media md ON md.id = f.thumb_media_id
         WHERE af.assistant_id IN (?)
         ORDER BY f.created_at, f.id`,
        [assistantIds],
      );
    },

    /** Hazır kapak yolları (sort_order) @returns {Promise<any[]>} */
    presets() {
      return db.query('SELECT path FROM assistant_cover_presets ORDER BY sort_order ASC, id ASC LIMIT 12');
    },

    /** @param {string} path CDN yolu (MEDIA_PREFIX'siz) */
    hasPreset(path) {
      return db.one('SELECT 1 AS ok FROM assistant_cover_presets WHERE path = ?', [path]);
    },

    /** Kullanıcının medya satırı (üretilen / yüklenen kapak) → küçük resim yolu @param {string} userId @param {string} path */
    mediaThumb(userId, path) {
      return db.one('SELECT path_thumb FROM media WHERE user_id = ? AND path_full = ? LIMIT 1', [userId, path]);
    },

    /** Üretilen kapağın medya satırı @param {{ id: string, userId: string, full: string, thumb: string, width: number, height: number, bytes: number }} m */
    insertCoverMedia(m) {
      return db.run(
        `INSERT INTO media (id, user_id, kind, path_full, path_thumb, width, height, bytes) VALUES (?, ?, 'covers', ?, ?, ?, ?, ?)`,
        [m.id, m.userId, m.full, m.thumb, m.width, m.height, m.bytes],
      );
    },

    /** @param {string} userId @param {import('mysql2/promise').PoolConnection} [conn] */
    async count(userId, conn) {
      const r = await db.one('SELECT COUNT(*) AS n FROM assistants WHERE user_id = ? AND deleted_at IS NULL', [userId], conn);
      return Number(r?.n ?? 0);
    },

    /**
     * @param {string} userId
     * @param {{ id: string, name: string, description: string, category: string, coverUrl: string | null, coverThumbUrl: string | null,
     *   instructions: string | null, modelId: string | null, starters: string[], fileIds: string[] }} a
     * @param {import('mysql2/promise').PoolConnection} conn
     */
    async insert(userId, a, conn) {
      await db.run(
        `INSERT INTO assistants (id, user_id, name, description, cover_url, cover_thumb_url, category, instructions, model_id, starters)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [a.id, userId, a.name, a.description, a.coverUrl, a.coverThumbUrl, a.category, a.instructions, a.modelId, JSON.stringify(a.starters)],
        conn,
      );
      if (a.fileIds.length) {
        await db.run('INSERT INTO assistant_files (assistant_id, file_id) VALUES ?', [a.fileIds.map((f) => [a.id, f])], conn);
      }
    },
  };
}

module.exports = { createAssistantsRepository, USER_LIMIT };
