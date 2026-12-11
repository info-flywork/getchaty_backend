'use strict';

const { randomUUID } = require('node:crypto');

const ANSWER_COLS = 'model_id, model_name, content, latency_ms, is_selected, feedback, position';

/**
 * Yalnızca SQL (comparisons, comparison_answers). Kullanıcıya ait her sorgu user_id ile filtrelenir; değerler parametreli (?).
 * `conn` verilirse sorgu o transaction içinde çalışır.
 * @param {import('../../config/db').Db} db
 */
function createCompareRepository(db) {
  return {
    /** Sahiplik + kayıt; lock = transaction içinde FOR UPDATE
     * @param {string} userId @param {string} id @param {any} [conn] @param {boolean} [lock] */
    find(userId, id, conn, lock = false) {
      return db.one(
        `SELECT id, user_id, chat_id, question, created_at FROM comparisons WHERE id = ? AND user_id = ?${lock ? ' FOR UPDATE' : ''}`,
        [id, userId], conn);
    },

    /** Yanıtlar (en çok 4), sıra position @param {string} comparisonId @param {any} [conn] */
    answers(comparisonId, conn) {
      return db.query(`SELECT ${ANSWER_COLS} FROM comparison_answers WHERE comparison_id = ? ORDER BY position`, [comparisonId], conn);
    },

    /** @param {string} comparisonId @param {string} modelId @param {any} [conn] */
    answer(comparisonId, modelId, conn) {
      return db.one(`SELECT ${ANSWER_COLS} FROM comparison_answers WHERE comparison_id = ? AND model_id = ?`, [comparisonId, modelId], conn);
    },

    /** Karşılaştırma + yanıtlar (tek toplu INSERT)
     * @param {{ userId: string, chatId: string | null, question: string, answers: any[] }} d @param {any} conn → yeni id */
    async insert(d, conn) {
      const id = randomUUID();
      await db.run('INSERT INTO comparisons (id, user_id, chat_id, question) VALUES (?, ?, ?, ?)', [id, d.userId, d.chatId, d.question], conn);
      await db.query(
        'INSERT INTO comparison_answers (comparison_id, model_id, model_name, content, latency_ms, is_selected, position) VALUES ?',
        [d.answers.map((a, i) => [id, a.modelId, a.modelName, a.content, a.latencyMs, a.selected ? 1 : 0, i])], conn);
      return id;
    },

    /** @param {string} comparisonId @param {{ modelId: string, modelName: string, content: string, latencyMs: number, position: number }} a @param {any} conn */
    insertAnswer(comparisonId, a, conn) {
      return db.run(
        'INSERT INTO comparison_answers (comparison_id, model_id, model_name, content, latency_ms, is_selected, position) VALUES (?, ?, ?, ?, ?, 0, ?)',
        [comparisonId, a.modelId, a.modelName, a.content, a.latencyMs, a.position], conn);
    },

    /** Seçili yanıt tek olur @param {string} comparisonId @param {string} modelId @param {any} conn */
    select(comparisonId, modelId, conn) {
      return db.run('UPDATE comparison_answers SET is_selected = (model_id = ?) WHERE comparison_id = ?', [modelId, comparisonId], conn);
    },

    /** @param {string} comparisonId @param {string} chatId @param {any} conn */
    setChat(comparisonId, chatId, conn) {
      return db.run('UPDATE comparisons SET chat_id = ? WHERE id = ?', [chatId, comparisonId], conn);
    },

    /** Sohbetin modelini değiştirir (kullanıcının kendi sohbeti) @param {string} userId @param {string} chatId @param {string} modelId @param {any} conn */
    setChatModel(userId, chatId, modelId, conn) {
      return db.run('UPDATE chats SET model_id = ? WHERE id = ? AND user_id = ? AND deleted_at IS NULL', [modelId, chatId, userId], conn);
    },

    /** @param {string} comparisonId @param {string} modelId @param {string} feedback */
    setFeedback(comparisonId, modelId, feedback) {
      return db.run('UPDATE comparison_answers SET feedback = ? WHERE comparison_id = ? AND model_id = ?', [feedback, comparisonId, modelId]);
    },
  };
}

module.exports = { createCompareRepository };
