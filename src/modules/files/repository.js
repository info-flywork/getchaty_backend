'use strict';

/** Liste / özet sütunları (extracted_text hiçbir zaman burada seçilmez) */
const COLS = `f.id, f.user_id, f.kind, f.name, f.mime_type, f.size_bytes, f.page_count, f.duration_ms, f.path,
  f.thumb_media_id, f.text_done, f.source, f.project_id, f.created_at, m.path_thumb`;

/**
 * Yalnızca SQL (user_files). Her sorgu kullanıcıya göre filtrelenir (user_id = ?); değerler parametreli (?).
 * @param {import('../../config/db').Db} db
 */
function createFilesRepository(db) {
  return {
    /** @param {string} userId @param {string} id */
    find(userId, id) {
      return db.one(
        `SELECT ${COLS} FROM user_files f LEFT JOIN media m ON m.id = f.thumb_media_id WHERE f.id = ? AND f.user_id = ?`,
        [id, userId],
      );
    },

    /** @param {string} userId @param {string} mediaId */
    findByMedia(userId, mediaId) {
      return db.one(
        `SELECT ${COLS} FROM user_files f LEFT JOIN media m ON m.id = f.thumb_media_id
         WHERE f.thumb_media_id = ? AND f.user_id = ? LIMIT 1`,
        [mediaId, userId],
      );
    },

    /** @param {string} userId @param {string} id */
    textOf(userId, id) {
      return db.one('SELECT extracted_text FROM user_files WHERE id = ? AND user_id = ?', [id, userId]);
    },

    /** @param {string} userId @param {string} id @param {string | null} text @param {number | null} pages */
    async setText(userId, id, text, pages) {
      await db.run(
        'UPDATE user_files SET extracted_text = ?, page_count = COALESCE(?, page_count), text_done = 1 WHERE id = ? AND user_id = ?',
        [text, pages, id, userId],
      );
    },

    /**
     * @param {string} userId
     * @param {{ id: string, kind: string, name: string, mime: string, size: number, pages: number | null, durationMs: number | null,
     *   path: string, thumbMediaId?: string | null, text: string | null, textDone: boolean, source: string, projectId?: string | null }} d
     */
    async create(userId, d) {
      await db.run(
        `INSERT INTO user_files (id, user_id, kind, name, mime_type, size_bytes, page_count, duration_ms, path, thumb_media_id,
           extracted_text, text_done, source, project_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [d.id, userId, d.kind, d.name, d.mime, d.size, d.pages, d.durationMs, d.path, d.thumbMediaId ?? null, d.text,
          d.textDone ? 1 : 0, d.source, d.projectId ?? null],
      );
      return /** @type {any} */ (await this.find(userId, d.id));
    },

    /** @param {string} userId @param {string} mediaId → medya satırı (görsel dosyaya bağlanırken) */
    media(userId, mediaId) {
      return db.one('SELECT id, path_full, path_thumb, bytes FROM media WHERE id = ? AND user_id = ?', [mediaId, userId]);
    },
  };
}

module.exports = { createFilesRepository };
