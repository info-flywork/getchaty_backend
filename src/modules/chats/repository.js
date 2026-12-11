'use strict';

const { randomUUID } = require('node:crypto');

/** Hücre sütunları (SELECT * yok); model / asistan adı JOIN ile — N+1 yok. Asistan adı: katalogsa dil → en → satır adı */
const SELECT = `c.id, c.title, c.kind, c.model_id, COALESCE(m.name, c.model_id) AS model_name, c.assistant_id,
  COALESCE(JSON_UNQUOTE(JSON_EXTRACT(a.i18n, ?)), JSON_UNQUOTE(JSON_EXTRACT(a.i18n, ?)), a.name) AS assistant_name,
  c.project_id, c.source_url, c.last_message_preview, c.updated_at, c.is_saved, c.message_count, c.settings, c.share_token`;
const FROM = `FROM chats c
  LEFT JOIN ai_models m ON m.id = c.model_id
  LEFT JOIN assistants a ON a.id = c.assistant_id`;

/** @param {string} locale iki harfli, doğrulanmış — JSON yolu parametreli */
const nameParams = (locale) => [`$."${locale}"."name"`, '$."en"."name"'];

/**
 * Yalnızca SQL (chats). Kullanıcıya ait her sorgu user_id ile filtrelenir; değerler parametreli (?).
 * `conn` verilirse sorgu o transaction içinde çalışır.
 * @param {import('../../config/db').Db} db
 */
function createChatsRepository(db) {
  const repo = {
    /**
     * İmleçli sayfalama: imleç sıralamanın iki sütununu taşır (updated_at, id) — ikisi de DESC.
     * @param {string} userId @param {string} locale @param {{ cursor?: string, limit: number }} page
     */
    async list(userId, locale, { cursor, limit }) {
      let after = null;
      if (cursor) {
        const [ts, id] = Buffer.from(cursor, 'base64url').toString('utf8').split('|');
        if (ts && id && !Number.isNaN(new Date(ts).getTime())) after = { ts: new Date(ts), id };
      }
      const rows = await db.query(
        `SELECT ${SELECT} ${FROM}
         WHERE c.user_id = ? AND c.deleted_at IS NULL
           AND (? IS NULL OR (c.updated_at, c.id) < (?, ?))
         ORDER BY c.updated_at DESC, c.id DESC
         LIMIT ?`,
        [...nameParams(locale), userId, after ? 1 : null, after?.ts ?? null, after?.id ?? null, limit + 1],
      );
      const more = rows.length > limit;
      const page = rows.slice(0, limit);
      const last = page[page.length - 1];
      const key = last ? `${new Date(last.updated_at).toISOString()}|${last.id}` : '';
      return { rows: page, nextCursor: more && last ? Buffer.from(key).toString('base64url') : null };
    },

    /** Tek sohbet (hücre şekli) @param {string} userId @param {string} locale @param {string} id @param {any} [conn] */
    find(userId, locale, id, conn) {
      return db.one(
        `SELECT ${SELECT} ${FROM} WHERE c.id = ? AND c.user_id = ? AND c.deleted_at IS NULL`,
        [...nameParams(locale), id, userId], conn);
    },

    /** Yalnızca sahiplik / ham satır @param {string} userId @param {string} id @param {any} [conn] */
    owned(userId, id, conn) {
      return db.one(
        'SELECT id, user_id, project_id, share_token FROM chats WHERE id = ? AND user_id = ? AND deleted_at IS NULL',
        [id, userId], conn);
    },

    /** Katalog asistanı ya da kullanıcının kendisi mi @param {string} userId @param {string} assistantId */
    async assistantUsable(userId, assistantId) {
      const row = await db.one(
        'SELECT id FROM assistants WHERE id = ? AND deleted_at IS NULL AND (user_id IS NULL OR user_id = ?)',
        [assistantId, userId]);
      return Boolean(row);
    },

    /**
     * @param {{ userId: string, title: string, kind: string, modelId: string, assistantId?: string | null,
     *   projectId?: string | null, sourceUrl?: string | null }} d @param {any} conn → yeni id
     */
    async insert(d, conn) {
      const id = randomUUID();
      await db.run(
        `INSERT INTO chats (id, user_id, title, kind, model_id, assistant_id, project_id, source_url)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, d.userId, d.title, d.kind, d.modelId, d.assistantId ?? null, d.projectId ?? null, d.sourceUrl ?? null], conn);
      return id;
    },

    /** @param {string} userId @param {string} id @param {{ title?: string, modelId?: string }} patch */
    async update(userId, id, patch) {
      const sets = [];
      const args = [];
      if (patch.title !== undefined) { sets.push('title = ?'); args.push(patch.title); }
      if (patch.modelId !== undefined) { sets.push('model_id = ?'); args.push(patch.modelId); }
      if (!sets.length) return;
      await db.run(`UPDATE chats SET ${sets.join(', ')} WHERE id = ? AND user_id = ? AND deleted_at IS NULL`, [...args, id, userId]);
    },

    /** @param {string} userId @param {string} id @param {unknown} settings */
    async setSettings(userId, id, settings) {
      await db.run('UPDATE chats SET settings = ? WHERE id = ? AND user_id = ? AND deleted_at IS NULL',
        [JSON.stringify(settings), id, userId]);
    },

    /** @param {string} userId @param {string} id */
    async markSaved(userId, id) {
      await db.run('UPDATE chats SET is_saved = 1 WHERE id = ? AND user_id = ? AND deleted_at IS NULL', [id, userId]);
    },

    /** Yumuşak silme; true = silindi @param {string} userId @param {string} id @param {any} conn */
    async softDelete(userId, id, conn) {
      const r = await db.run(
        'UPDATE chats SET deleted_at = UTC_TIMESTAMP(3), share_token = NULL WHERE id = ? AND user_id = ? AND deleted_at IS NULL',
        [id, userId], conn);
      return r.affectedRows > 0;
    },

    /** Silinecek sohbetlerin proje başına sayısı (yalnızca etkilenen projeler) @param {string} userId @param {any} conn */
    projectCounts(userId, conn) {
      return db.query(
        `SELECT project_id, COUNT(*) AS n FROM chats
         WHERE user_id = ? AND deleted_at IS NULL AND project_id IS NOT NULL GROUP BY project_id`,
        [userId], conn);
    },

    /** Hepsini sil; silinen sayısı @param {string} userId @param {any} conn */
    async softDeleteAll(userId, conn) {
      const r = await db.run(
        'UPDATE chats SET deleted_at = UTC_TIMESTAMP(3), share_token = NULL WHERE user_id = ? AND deleted_at IS NULL',
        [userId], conn);
      return r.affectedRows;
    },

    /** Son mesaj bilgisi (mesaj modülü / stüdyo çağırır) @param {string} chatId @param {string} preview @param {number} delta @param {any} [conn] */
    async touch(chatId, preview, delta, conn) {
      await db.run(
        `UPDATE chats SET updated_at = UTC_TIMESTAMP(3), last_message_preview = ?, message_count = GREATEST(message_count + ?, 0)
         WHERE id = ? AND deleted_at IS NULL`,
        [String(preview ?? '').slice(0, 200), delta, chatId], conn);
    },

    /** @param {string} id @param {string} token */
    async setShare(id, token) {
      await db.run('UPDATE chats SET share_token = ? WHERE id = ? AND share_token IS NULL AND deleted_at IS NULL', [token, id]);
      return (await db.one('SELECT share_token FROM chats WHERE id = ? AND deleted_at IS NULL', [id]))?.share_token ?? null;
    },

    /** @param {string} token */
    byShareToken(token) {
      return db.one(
        `SELECT id, user_id, title, kind, model_id, last_message_preview, updated_at, message_count
         FROM chats WHERE share_token = ? AND deleted_at IS NULL`, [token]);
    },

    /** @param {string} userId @param {string} locale @param {string} projectId @param {number} limit */
    listByProject(userId, locale, projectId, limit) {
      return db.query(
        `SELECT ${SELECT} ${FROM}
         WHERE c.project_id = ? AND c.user_id = ? AND c.deleted_at IS NULL
         ORDER BY c.updated_at DESC, c.id DESC LIMIT ?`,
        [...nameParams(locale), projectId, userId, limit]);
    },

    /** Başlık / son mesaj arama (ngram tam metin) @param {string} userId @param {string} locale @param {string} q @param {number} limit */
    search(userId, locale, q, limit) {
      return db.query(
        `SELECT ${SELECT} ${FROM}
         WHERE c.user_id = ? AND c.deleted_at IS NULL AND MATCH(c.title, c.last_message_preview) AGAINST (? IN NATURAL LANGUAGE MODE)
         LIMIT ?`,
        [...nameParams(locale), userId, q, limit]);
    },

    /** @param {string} userId @param {string} locale @param {number} limit */
    recent(userId, locale, limit) {
      return db.query(
        `SELECT ${SELECT} ${FROM}
         WHERE c.user_id = ? AND c.deleted_at IS NULL
         ORDER BY c.updated_at DESC, c.id DESC LIMIT ?`,
        [...nameParams(locale), userId, limit]);
    },
  };
  return repo;
}

module.exports = { createChatsRepository };
