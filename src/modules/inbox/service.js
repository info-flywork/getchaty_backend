'use strict';

/** Bildirim listesinde görünen iş türleri (sohbet içi görsel hariç: o sohbette görünür) */
const KINDS = ['studio.youtube', 'studio.file_analysis', 'studio.file_translation', 'studio.image', 'studio.transform', 'studio.video'];
const LIMIT = 50;

/**
 * Bildirimler ekranı: son 30 günde biten (hazır / başarısız) stüdyo işleri.
 * Ayrı tablo yok — kaynak `tasks`; okundu bilgisi kullanıcıdaki tek zaman damgası.
 * @param {import('../../container').Container} deps
 */
function createService(deps) {
  const { db } = deps;

  /** @param {any} row */
  function itemOf(row) {
    const input = row.input ?? {};
    const result = row.result ?? {};
    const title = String(row.chat_title ?? input.title ?? input.prompt ?? input.question ?? '').slice(0, 140);
    return {
      id: row.id,
      kind: String(row.kind).replace(/^studio\./, ''),
      status: row.status === 'done' ? 'done' : 'failed',
      title,
      chat_id: result.chat_id ?? null,
      media_id: result.media_id ?? null,
      created_at: new Date(row.updated_at).toISOString(),
      read: row.seen_at != null && new Date(row.updated_at) <= new Date(row.seen_at),
    };
  }

  return {
    /** GET /notifications @param {{ id: string }} user */
    async list(user) {
      const rows = await db.query(
        `SELECT t.id, t.kind, t.status, t.input, t.result, t.updated_at, u.inbox_seen_at AS seen_at, c.title AS chat_title
         FROM tasks t
         JOIN users u ON u.id = t.user_id
         LEFT JOIN chats c ON c.id = JSON_UNQUOTE(JSON_EXTRACT(t.result, '$.chat_id'))
         WHERE t.user_id = ? AND t.kind IN (?) AND t.status IN ('done', 'failed')
           AND JSON_EXTRACT(t.input, '$.chat_message_id') IS NULL
           AND t.updated_at > UTC_TIMESTAMP(3) - INTERVAL 30 DAY
         ORDER BY t.updated_at DESC LIMIT ?`,
        [user.id, KINDS, LIMIT],
      );
      const items = rows.map(itemOf);
      return { items, unread: items.filter((i) => !i.read).length };
    },

    /** POST /notifications/seen — tümünü okundu yap */
    async markSeen(/** @type {{ id: string }} */ user) {
      await db.run('UPDATE users SET inbox_seen_at = UTC_TIMESTAMP(3) WHERE id = ?', [user.id]);
      return { unread: 0 };
    },
  };
}

module.exports = { createService, KINDS };
