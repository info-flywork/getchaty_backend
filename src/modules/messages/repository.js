'use strict';

/** Mesaj hücresi sütunları (SELECT * yok) */
const COLS = `id, chat_id, role, content, model_id, model_name, status, feedback, attachments, web_search, source_label,
  client_id, created_at`;

/** @param {string | undefined} cursor base64url("ISO|id") → { ts, id } ya da null */
function decodeCursor(cursor) {
  if (!cursor) return null;
  const [ts, id] = Buffer.from(cursor, 'base64url').toString('utf8').split('|');
  return ts && id && !Number.isNaN(new Date(ts).getTime()) ? { ts: new Date(ts), id } : null;
}

/** @param {{ created_at: Date, id: string }} row */
const encodeCursor = (row) => Buffer.from(`${new Date(row.created_at).toISOString()}|${row.id}`).toString('base64url');

/**
 * Yalnızca SQL (chat_messages). Kullanıcıya ait her sorgu user_id ile (ya da sahipliği doğrulanmış chat_id ile)
 * filtrelenir; değerler parametreli (?). `conn` verilirse sorgu o transaction içinde çalışır.
 * @param {import('../../config/db').Db} db
 */
function createMessagesRepository(db) {
  return {
    /** Sohbet görseli başlatılamadı: ek kalkar, içerik sebep olur @param {string} userId @param {string} id @param {string} reason */
    async setImageFailed(userId, id, reason) {
      await db.query('UPDATE chat_messages SET attachments = NULL, content = ? WHERE id = ? AND user_id = ?', [reason, id, userId]);
    },

    /**
     * Sohbetin sayfası: en yeni önce çekilir (imleç geriye), dönüş created_at ASC. İmleç sıralamayla aynı iki sütun.
     * @param {string} chatId @param {{ cursor?: string, limit: number }} page
     */
    async list(chatId, { cursor, limit }) {
      const after = decodeCursor(cursor);
      const rows = await db.query(
        `SELECT ${COLS} FROM chat_messages
         WHERE chat_id = ? AND (? IS NULL OR (created_at, id) < (?, ?))
         ORDER BY created_at DESC, id DESC
         LIMIT ?`,
        [chatId, after ? 1 : null, after?.ts ?? null, after?.id ?? null, limit + 1]);
      const more = rows.length > limit;
      const page = rows.slice(0, limit);
      const oldest = page[page.length - 1];
      return { rows: page.reverse(), nextCursor: more && oldest ? encodeCursor(oldest) : null };
    },

    /** Tek mesaj (sohbet + kullanıcı eşleşmeli) @param {string} userId @param {string} chatId @param {string} id @param {any} [conn] */
    find(userId, chatId, id, conn) {
      return db.one(
        `SELECT ${COLS} FROM chat_messages WHERE id = ? AND chat_id = ? AND user_id = ?`,
        [id, chatId, userId], conn);
    },

    /** Bağlam: son N mesaj, created_at ASC döner @param {string} chatId @param {number} limit */
    async recent(chatId, limit) {
      const rows = await db.query(
        'SELECT role, content FROM chat_messages WHERE chat_id = ? ORDER BY created_at DESC, id DESC LIMIT ?',
        [chatId, limit]);
      return rows.reverse();
    },

    /** Bağlam: verilen mesajdan ÖNCEKİ son N mesaj (ASC) @param {string} chatId @param {Date} ts @param {string} id @param {number} limit */
    async before(chatId, ts, id, limit) {
      const rows = await db.query(
        `SELECT role, content FROM chat_messages
         WHERE chat_id = ? AND (created_at, id) < (?, ?)
         ORDER BY created_at DESC, id DESC LIMIT ?`,
        [chatId, ts, id, limit]);
      return rows.reverse();
    },

    /** Mesajdan sonra mesaj var mı (yeniden üretimde önizleme güncellensin mi) @param {string} chatId @param {Date} ts @param {string} id */
    async hasAfter(chatId, ts, id) {
      return Boolean(await db.one(
        'SELECT id FROM chat_messages WHERE chat_id = ? AND (created_at, id) > (?, ?) LIMIT 1', [chatId, ts, id]));
    },

    /**
     * @param {{ id: string, chatId: string, userId: string, role: 'user' | 'assistant', content: string, modelId?: string | null,
     *   modelName?: string | null, attachments?: unknown[], webSearch?: boolean, sourceLabel?: string | null,
     *   replyToId?: string | null, tokenCost?: number, createdAt: Date }[]} list @param {any} conn
     */
    async insertMany(list, conn) {
      await db.run(
        `INSERT INTO chat_messages (id, chat_id, user_id, role, content, model_id, model_name, attachments, web_search,
           source_label, reply_to_id, token_cost, created_at) VALUES ?`,
        [list.map((m) => [m.id, m.chatId, m.userId, m.role, m.content, m.modelId ?? null, m.modelName ?? null,
          m.attachments?.length ? JSON.stringify(m.attachments) : null, m.webSearch ? 1 : 0, m.sourceLabel ?? null,
          m.replyToId ?? null, m.tokenCost ?? 0, m.createdAt])], conn);
    },

    /** Yeniden üretim: yanıtın YERİNE yazar (created_at korunur) @param {string} userId @param {string} id
     * @param {{ content: string, modelId: string, modelName: string, webSearch: boolean, sourceLabel: string | null, tokenCost: number }} d @param {any} conn */
    async replace(userId, id, d, conn) {
      await db.run(
        `UPDATE chat_messages SET content = ?, model_id = ?, model_name = ?, web_search = ?, source_label = ?, token_cost = ?,
           status = 'done', feedback = 'none' WHERE id = ? AND user_id = ?`,
        [d.content, d.modelId, d.modelName, d.webSearch ? 1 : 0, d.sourceLabel, d.tokenCost, id, userId], conn);
    },

    /** @param {string} userId @param {string} id @param {string} feedback */
    async setFeedback(userId, id, feedback) {
      await db.run('UPDATE chat_messages SET feedback = ? WHERE id = ? AND user_id = ?', [feedback, id, userId]);
    },

    /** İlk mesajsa sohbet başlığı = kullanıcı metninin başı (sayaç artmadan ÖNCE çağrılır) @param {string} userId @param {string} chatId @param {string} title @param {any} conn */
    async setTitleIfFirst(userId, chatId, title, conn) {
      await db.run('UPDATE chats SET title = ? WHERE id = ? AND user_id = ? AND message_count = 0 AND deleted_at IS NULL',
        [title, chatId, userId], conn);
    },

    /** Asistan istemi + bilgi dosyası kimlikleri: katalog ya da kullanıcının kendisi @param {string} userId @param {string} assistantId */
    async assistantContext(userId, assistantId) {
      const a = await db.one(
        'SELECT instructions FROM assistants WHERE id = ? AND deleted_at IS NULL AND (user_id IS NULL OR user_id = ?)',
        [assistantId, userId]);
      if (!a) return null;
      const files = await db.query(
        `SELECT f.id, f.name FROM assistant_files af JOIN user_files f ON f.id = af.file_id
         WHERE af.assistant_id = ? AND f.user_id = ? LIMIT 10`, [assistantId, userId]);
      return { instructions: a.instructions ?? '', files };
    },

    /** Dışa aktarma: silinmemiş sohbetler, (updated_at, id) DESC imleçli parça @param {string} userId @param {{ ts: Date, id: string } | null} after @param {number} limit */
    exportChats(userId, after, limit) {
      return db.query(
        `SELECT id, title, kind, model_id, created_at, updated_at FROM chats
         WHERE user_id = ? AND deleted_at IS NULL AND (? IS NULL OR (updated_at, id) < (?, ?))
         ORDER BY updated_at DESC, id DESC LIMIT ?`,
        [userId, after ? 1 : null, after?.ts ?? null, after?.id ?? null, limit]);
    },

    /** Dışa aktarma: parçadaki sohbetlerin mesajları (tek IN sorgusu; üst sınır +1 satır) @param {string[]} chatIds @param {number} limit */
    exportMessages(chatIds, limit) {
      if (!chatIds.length) return Promise.resolve([]);
      return db.query(
        `SELECT chat_id, role, content, model_name, feedback, created_at FROM chat_messages
         WHERE chat_id IN (?) ORDER BY chat_id, created_at, id LIMIT ?`, [chatIds, limit]);
    },

    /** Paylaşım sayfası: son N mesaj (ASC) @param {string} userId @param {string} chatId @param {number} limit */
    async transcript(userId, chatId, limit) {
      const rows = await db.query(
        `SELECT id, role, content, created_at FROM chat_messages WHERE chat_id = ? AND user_id = ?
         ORDER BY created_at DESC, id DESC LIMIT ?`, [chatId, userId, limit]);
      return rows.reverse();
    },
  };
}

module.exports = { createMessagesRepository, decodeCursor };
