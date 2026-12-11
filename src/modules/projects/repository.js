'use strict';

const COLS = 'id, user_id, name, item_count, share_token, updated_at';

/**
 * Yalnızca SQL (projects). Kullanıcıya ait her sorgu user_id ile filtrelenir; değerler parametreli (?).
 * `conn` verilirse sorgu o transaction içinde çalışır.
 * @param {import('../../config/db').Db} db
 */
function createProjectsRepository(db) {
  return {
    /** @param {string} userId @param {string} id @param {any} [conn] */
    find(userId, id, conn) {
      return db.one(`SELECT ${COLS} FROM projects WHERE id = ? AND user_id = ? AND deleted_at IS NULL`, [id, userId], conn);
    },

    /** @param {string} userId */
    async countActive(userId) {
      const r = await db.one('SELECT COUNT(*) AS n FROM projects WHERE user_id = ? AND deleted_at IS NULL', [userId]);
      return Number(r?.n ?? 0);
    },

    /** @param {string} userId @param {string} id @param {string} name */
    async create(userId, id, name) {
      await db.run('INSERT INTO projects (id, user_id, name) VALUES (?, ?, ?)', [id, userId, name]);
      return this.find(userId, id);
    },

    /** @param {string} userId @param {string} id @param {string} name */
    async rename(userId, id, name) {
      const r = await db.run('UPDATE projects SET name = ? WHERE id = ? AND user_id = ? AND deleted_at IS NULL', [name, id, userId]);
      return r.affectedRows ? this.find(userId, id) : null;
    },

    /** Yumuşak silme; true = silindi @param {string} userId @param {string} id @param {any} conn */
    async softDelete(userId, id, conn) {
      const r = await db.run('UPDATE projects SET deleted_at = NOW(3) WHERE id = ? AND user_id = ? AND deleted_at IS NULL', [id, userId], conn);
      return r.affectedRows > 0;
    },

    /** İçindekilerin project_id'si NULL (silinmez) @param {string} userId @param {string} id @param {any} conn */
    async detachItems(userId, id, conn) {
      await db.run('UPDATE user_files SET project_id = NULL WHERE project_id = ? AND user_id = ?', [id, userId], conn);
    },

    /** @param {string} id @param {number} delta @param {any} [conn] */
    async bump(id, delta, conn) {
      await db.run('UPDATE projects SET item_count = GREATEST(item_count + ?, 0), updated_at = NOW(3) WHERE id = ?', [delta, id], conn);
    },

    /** Dosyayı projeye bağlar; false = zaten bağlıydı @param {string} userId @param {string} fileId @param {string} projectId @param {any} conn */
    async attachFile(userId, fileId, projectId, conn) {
      const r = await db.run(
        'UPDATE user_files SET project_id = ? WHERE id = ? AND user_id = ? AND (project_id IS NULL OR project_id <> ?)',
        [projectId, fileId, userId, projectId], conn);
      return r.affectedRows > 0;
    },

    /** @param {string} userId @param {string} id @param {string} token */
    async setShare(userId, id, token) {
      await db.run('UPDATE projects SET share_token = ? WHERE id = ? AND user_id = ? AND share_token IS NULL', [token, id, userId]);
      return (await db.one('SELECT share_token FROM projects WHERE id = ? AND user_id = ? AND deleted_at IS NULL', [id, userId]))?.share_token ?? null;
    },

    /** @param {string} token */
    byShareToken(token) {
      return db.one(`SELECT ${COLS} FROM projects WHERE share_token = ? AND deleted_at IS NULL`, [token]);
    },
  };
}

module.exports = { createProjectsRepository };
