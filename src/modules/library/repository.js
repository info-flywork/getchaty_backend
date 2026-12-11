'use strict';

const PROJECT_COLS = 'id, name, item_count, share_token, updated_at';

/**
 * Yalnızca SQL (projeler + proje dosyaları; sohbet / medya sorguları kendi modüllerinde).
 * Kullanıcıya ait her sorgu user_id ile filtrelenir; değerler parametreli (?).
 * @param {import('../../config/db').Db} db
 */
function createLibraryRepository(db) {
  return {
    /** Son projeler (updated_at DESC) @param {string} userId @param {number} limit */
    recentProjects(userId, limit) {
      return db.query(
        `SELECT ${PROJECT_COLS} FROM projects WHERE user_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC, id DESC LIMIT ?`,
        [userId, limit]);
    },

    /** Proje adı araması (FULLTEXT ngram, NATURAL LANGUAGE MODE: sonuçlar alaka sırasıyla gelir; ORDER BY MATCH sıralaması
     * tüm eşleşmeler üzerinde çalıştığı için 3x yavaştır) @param {string} userId @param {string} query @param {number} limit */
    searchProjects(userId, query, limit) {
      return db.query(
        `SELECT ${PROJECT_COLS} FROM projects WHERE user_id = ? AND deleted_at IS NULL
           AND MATCH(name) AGAINST (? IN NATURAL LANGUAGE MODE) LIMIT ?`,
        [userId, query, limit]);
    },

    /** Projedeki dosyalar (extracted_text seçilmez) @param {string} userId @param {string} projectId @param {number} limit */
    projectFiles(userId, projectId, limit) {
      return db.query(
        `SELECT f.id, f.kind, f.name, f.mime_type, f.size_bytes, f.page_count, f.duration_ms, f.path, m.path_thumb
         FROM user_files f LEFT JOIN media m ON m.id = f.thumb_media_id
         WHERE f.project_id = ? AND f.user_id = ? ORDER BY f.created_at DESC, f.id DESC LIMIT ?`,
        [projectId, userId, limit]);
    },
  };
}

module.exports = { createLibraryRepository };
