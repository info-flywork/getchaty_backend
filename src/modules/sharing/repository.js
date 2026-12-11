'use strict';

/**
 * Yalnızca SQL (sharing). Sohbet / proje / mesaj okuması kendi modüllerinin servislerinden; burada yalnızca
 * projenin görsel küçük resimleri. Değerler parametreli (?).
 * @param {import('../../config/db').Db} db
 */
function createSharingRepository(db) {
  return {
    /** Projedeki görsellerin küçük resimleri (en yeni önce; ix_user_files_project) @param {string} userId @param {string} projectId @param {number} limit */
    thumbs(userId, projectId, limit) {
      return db.query(
        `SELECT f.id, m.path_thumb
         FROM user_files f JOIN media m ON m.id = f.thumb_media_id
         WHERE f.project_id = ? AND f.user_id = ? AND f.kind = 'image'
         ORDER BY f.created_at DESC LIMIT ?`,
        [projectId, userId, limit]);
    },
  };
}

module.exports = { createSharingRepository };
