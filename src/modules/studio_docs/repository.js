'use strict';

/**
 * Yalnızca SQL (web_pages + sohbet mesajı eki). Kullanıcıya ait her sorgu user_id ile filtrelenir; değerler parametreli (?).
 * @param {import('../../config/db').Db} db
 */
function createStudioDocsRepository(db) {
  return {
    /** @param {{ id: string, userId: string, chatId: string, url: string, title: string, wordCount: number, content: string }} d @param {any} conn */
    async insertPage(d, conn) {
      await db.run(
        'INSERT INTO web_pages (id, user_id, chat_id, url, title, word_count, content) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [d.id, d.userId, d.chatId, d.url, d.title, d.wordCount, d.content], conn);
    },

    /** Sayfa + metni (yalnızca sahibi) @param {string} userId @param {string} id */
    findPage(userId, id) {
      return db.one('SELECT id, chat_id, title, content FROM web_pages WHERE id = ? AND user_id = ?', [id, userId]);
    },

    // ---- görev (tasks) yardımcıları — stüdyo iptal ucuyla aynı iade bayrağı (input.refunded) ----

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

    /** İade hakkını atomik alır (çift iade yok); true = iade bu çağrıya düştü @param {string} id */
    async claimRefund(id) {
      const r = await db.run(
        `UPDATE tasks SET input = JSON_SET(input, '$.refunded', true)
         WHERE id = ? AND JSON_EXTRACT(input, '$.refunded') IS NULL`, [id]);
      return r.affectedRows > 0;
    },

    /** Sohbet başlığı (ilk mesaj başlığı otomatik koyar; araç sohbetinde dosya adı / video başlığı olur)
     * @param {string} userId @param {string} chatId @param {string} title @param {any} conn */
    async setChatTitle(userId, chatId, title, conn) {
      await db.run('UPDATE chats SET title = ? WHERE id = ? AND user_id = ?', [title.slice(0, 120), chatId, userId], conn);
    },

    /** Yanıt mesajına dosya eki (çeviri dosyası) @param {string} userId @param {string} messageId @param {unknown[]} attachments @param {any} conn */
    async setAttachments(userId, messageId, attachments, conn) {
      await db.run('UPDATE chat_messages SET attachments = ? WHERE id = ? AND user_id = ?',
        [JSON.stringify(attachments), messageId, userId], conn);
    },
  };
}

module.exports = { createStudioDocsRepository };
