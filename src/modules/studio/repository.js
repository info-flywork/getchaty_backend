'use strict';

/** Kart (GeneratedMedia) için gereken sütunlar — SELECT * yok */
const CARD_COLS = `id, kind, tool, prompt, style_key, aspect_ratio, token_cost, path_full, path_thumb, variation_paths,
  duration_sec, is_saved, project_id, created_at`;

/**
 * Yalnızca SQL (generated_media + görev durumu için tasks). Kullanıcıya ait her sorgu user_id ile filtrelenir;
 * değerler parametreli (?).
 * @param {import('../../config/db').Db} db
 */
function createStudioRepository(db) {
  return {
    /** @param {string} userId @param {string} id */
    find(userId, id) {
      return db.one(`SELECT ${CARD_COLS} FROM generated_media WHERE id = ? AND user_id = ? AND deleted_at IS NULL`, [id, userId]);
    },

    /** Yeni satır; alan adları sütun adlarıdır @param {Record<string, any>} row @param {any} [conn] */
    async insert(row, conn) {
      await db.run(
        `INSERT INTO generated_media (id, user_id, kind, tool, prompt, style_key, aspect_ratio, token_cost, path_full, path_thumb,
           duration_sec, source_media_id, project_id, task_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [row.id, row.user_id, row.kind, row.tool, row.prompt, row.style_key ?? null, row.aspect_ratio, row.token_cost,
          row.path_full, row.path_thumb, row.duration_sec ?? null, row.source_media_id ?? null, row.project_id ?? null,
          row.task_id ?? null], conn);
    },

    /** İdempotent: satır varsa true (zaten kayıtlı olsa da) @param {string} userId @param {string} id */
    async markSaved(userId, id) {
      await db.run('UPDATE generated_media SET is_saved = 1 WHERE id = ? AND user_id = ? AND deleted_at IS NULL', [id, userId]);
      return Boolean(await db.one('SELECT id FROM generated_media WHERE id = ? AND user_id = ? AND deleted_at IS NULL', [id, userId]));
    },

    /** Son üretilenler (en yeni önce) @param {string} userId @param {number} limit */
    recent(userId, limit) {
      return db.query(
        `SELECT ${CARD_COLS} FROM generated_media WHERE user_id = ? AND deleted_at IS NULL ORDER BY created_at DESC, id DESC LIMIT ?`,
        [userId, limit]);
    },

    /** @param {string} userId @param {string} projectId @param {number} limit */
    listByProject(userId, projectId, limit) {
      return db.query(
        `SELECT ${CARD_COLS} FROM generated_media WHERE project_id = ? AND user_id = ? AND deleted_at IS NULL
         ORDER BY created_at DESC, id DESC LIMIT ?`,
        [projectId, userId, limit]);
    },

    /** İstem araması (FULLTEXT ngram) @param {string} userId @param {string} q @param {number} limit */
    search(userId, q, limit) {
      return db.query(
        `SELECT ${CARD_COLS} FROM generated_media WHERE user_id = ? AND deleted_at IS NULL
           AND MATCH(prompt) AGAINST (? IN NATURAL LANGUAGE MODE) LIMIT ?`,
        [userId, q, limit]);
    },

    // ---- görev (tasks) yardımcıları ----

    /** İş, girdisindeki tek kullanımlık anahtarla bulunur (kuyruk kimliği handler'a verilmez)
     * @param {string} userId @param {string} nonce */
    findTaskByNonce(userId, nonce) {
      return db.one(
        `SELECT id, status FROM tasks WHERE user_id = ? AND kind LIKE 'studio.%' AND created_at >= UTC_TIMESTAMP(3) - INTERVAL 1 DAY
           AND JSON_UNQUOTE(JSON_EXTRACT(input, '$.nonce')) = ? ORDER BY created_at DESC LIMIT 1`,
        [userId, nonce]);
    },

    /** @param {string} id */
    taskStatus(id) {
      return db.one('SELECT status FROM tasks WHERE id = ?', [id]);
    },

    /** Stüdyo işi (yalnızca kendisininki) @param {string} userId @param {string} id */
    findTask(userId, id) {
      return db.one("SELECT id, kind, status, input FROM tasks WHERE id = ? AND user_id = ? AND kind LIKE 'studio.%'", [id, userId]);
    },

    /** Kuyruktaki / çalışan işi iptal eder; true = bu çağrı iptal etti @param {string} id */
    async cancelTask(id) {
      const r = await db.run(
        "UPDATE tasks SET status = 'failed', error = 'CANCELLED' WHERE id = ? AND status IN ('queued', 'running')", [id]);
      return r.affectedRows > 0;
    },

    /** İade hakkını atomik alır (çift iade yok); true = iade bu çağrıya düştü @param {string} id */
    async claimRefund(id) {
      const r = await db.run(
        `UPDATE tasks SET input = JSON_SET(input, '$.refunded', true)
         WHERE id = ? AND JSON_EXTRACT(input, '$.refunded') IS NULL`, [id]);
      return r.affectedRows > 0;
    },

    /** Bu işe ait üretilmiş medya var mı @param {string} taskId */
    async hasMediaForTask(taskId) {
      return Boolean(await db.one('SELECT id FROM generated_media WHERE task_id = ? LIMIT 1', [taskId]));
    },

    /** Son 1 günde başarısız olan stüdyo işleri (yetim dosya / iade taraması) */
    recentFailedTasks() {
      return db.query(
        `SELECT id, user_id, kind, input FROM tasks WHERE status = 'failed' AND kind LIKE 'studio.%'
           AND updated_at >= UTC_TIMESTAMP(3) - INTERVAL 1 DAY ORDER BY updated_at DESC LIMIT 200`);
    },

    /** Hesap silme: kullanıcının dosya yolları @param {string} userId */
    pathsOf(userId) {
      return db.query('SELECT path_full, path_thumb, variation_paths FROM generated_media WHERE user_id = ?', [userId]);
    },
  };
}

module.exports = { createStudioRepository };
