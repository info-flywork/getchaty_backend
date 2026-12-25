'use strict';

const { randomUUID } = require('node:crypto');

/** Detay için gereken sütunlar (SELECT * yok) */
const RUN_COLS = `r.id, r.template_id, r.goal, r.status, r.steps, r.completed_steps, r.report, r.task_id, r.is_saved,
  r.token_cost, r.created_at, t.i18n`;

/**
 * Yalnızca SQL (mission_templates, mission_runs). Kullanıcıya ait her sorgu user_id ile filtrelenir; değerler parametreli (?).
 * @param {import('../../config/db').Db} db
 */
function createMissionsRepository(db) {
  return {
    /** Etkin şablonlar (≤ 20 satır): sort_order ASC; step_count JSON uzunluğundan */
    listTemplates() {
      return db.query(
        `SELECT id, category, i18n, estimated_minutes, icon_key, JSON_LENGTH(steps) AS step_count
         FROM mission_templates WHERE is_active = 1 ORDER BY sort_order ASC, id ASC`,
      );
    },

    /** Etkin şablon (adımlar dahil) ya da null @param {string} id */
    template(id) {
      return db.one(
        `SELECT id, category, i18n, estimated_minutes, icon_key, steps, requires_file, token_cost
         FROM mission_templates WHERE id = ? AND is_active = 1`,
        [id],
      );
    },

    /** @param {string} userId */
    async countRunning(userId) {
      const r = await db.one("SELECT COUNT(*) AS n FROM mission_runs WHERE user_id = ? AND status = 'running'", [userId]);
      return Number(r?.n ?? 0);
    },

    /** @param {string} userId @param {{ id?: string, templateId: string, goal: string, fileId: string | null, steps: any[], tokenCost: number }} d */
    async create(userId, d) {
      const id = d.id ?? randomUUID();
      await db.run(
        `INSERT INTO mission_runs (id, user_id, template_id, goal, file_id, status, steps, report, token_cost)
         VALUES (?, ?, ?, ?, ?, 'running', ?, '[]', ?)`,
        [id, userId, d.templateId, d.goal, d.fileId, JSON.stringify(d.steps), d.tokenCost],
      );
      return id;
    },

    /** @param {string} id @param {string} taskId */
    setTask(id, taskId) {
      return db.run('UPDATE mission_runs SET task_id = ? WHERE id = ?', [taskId, id]);
    },

    /** Kullanıcının görevi (şablon başlığı için i18n ile) @param {string} userId @param {string} id */
    find(userId, id) {
      return db.one(
        `SELECT ${RUN_COLS} FROM mission_runs r JOIN mission_templates t ON t.id = r.template_id
         WHERE r.id = ? AND r.user_id = ?`,
        [id, userId],
      );
    },

    /** İş (worker) için: sahibi sorguda @param {string} userId @param {string} id */
    findForTask(userId, id) {
      return db.one(
        'SELECT id, template_id, goal, file_id, status, token_cost FROM mission_runs WHERE id = ? AND user_id = ?',
        [id, userId],
      );
    },

    /** Hâlâ çalışıyor mu (iptal kontrolü) @param {string} id */
    async isRunning(id) {
      const r = await db.one('SELECT status FROM mission_runs WHERE id = ?', [id]);
      return r?.status === 'running';
    },

    /** Adım durumu (küçük UPDATE; GET ile canlı izlenir). done → completed_steps + 1
     * @param {string} id @param {number} i @param {'running' | 'done'} status @param {string} [detail] */
    async markStep(id, i, status, detail = '') {
      if (status === 'done') {
        return db.run(
          `UPDATE mission_runs SET steps = JSON_SET(steps, ?, 'done', ?, ?), completed_steps = completed_steps + 1
           WHERE id = ? AND status = 'running'`,
          [`$[${i}].status`, `$[${i}].detail`, detail, id],
        );
      }
      return db.run("UPDATE mission_runs SET steps = JSON_SET(steps, ?, ?) WHERE id = ? AND status = 'running'",
        [`$[${i}].status`, status, id]);
    },

    /** @param {string} id @param {{ title: string, body: string }[]} report → güncellendi mi */
    async complete(id, report) {
      const r = await db.run("UPDATE mission_runs SET status = 'completed', report = ? WHERE id = ? AND status = 'running'",
        [JSON.stringify(report), id]);
      return r.affectedRows > 0;
    },

    /** Çalışıyordu da başarısız yapıldı mı @param {string} id */
    async fail(id) {
      const r = await db.run("UPDATE mission_runs SET status = 'failed' WHERE id = ? AND status = 'running'", [id]);
      return r.affectedRows > 0;
    },

    /** Çalışıyordu da iptal edildi mi @param {string} userId @param {string} id */
    async cancel(userId, id) {
      const r = await db.run("UPDATE mission_runs SET status = 'cancelled' WHERE id = ? AND user_id = ? AND status = 'running'", [id, userId]);
      return r.affectedRows > 0;
    },

    /** İş satırını iptal olarak kapatır (tasks) @param {string} userId @param {string} taskId */
    cancelTask(userId, taskId) {
      return db.run(
        "UPDATE tasks SET status = 'failed', error = 'CANCELLED' WHERE id = ? AND user_id = ? AND status IN ('queued', 'running')",
        [taskId, userId],
      );
    },

    /** @param {string} userId @param {string} id */
    async save(userId, id) {
      await db.run('UPDATE mission_runs SET is_saved = 1 WHERE id = ? AND user_id = ?', [id, userId]);
    },

    /** @param {string} userId */
    async localeOf(userId) {
      const r = await db.one('SELECT locale FROM users WHERE id = ?', [userId]);
      return String(r?.locale ?? 'en');
    },
  };
}

module.exports = { createMissionsRepository };
