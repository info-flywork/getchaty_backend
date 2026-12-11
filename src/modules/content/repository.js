'use strict';

/**
 * Yalnızca SQL (faq_items, flywork_apps, release_notes, voices, feedback). Sabit içerik herkese ortak; geri bildirim
 * kullanıcıya ait. Değerler parametreli (?). Çeviri sütunu (i18n) satırda JSON — dil seçimi serviste.
 * @param {import('../../config/db').Db} db
 */
function createContentRepository(db) {
  return {
    /** SSS (≤ 30 satır) */
    faq: () => db.query('SELECT id, i18n FROM faq_items FORCE INDEX (ix_faq_items_sort) ORDER BY sort_order ASC, id ASC LIMIT 100'),

    /** Diğer uygulamalar (≤ 10) */
    apps: () =>
      db.query(
        'SELECT id, name, i18n, icon_url, store_url_ios, store_url_android FROM flywork_apps FORCE INDEX (ix_flywork_apps_sort) ORDER BY sort_order ASC, id ASC LIMIT 50',
      ),

    /** Sürüm notları, en yeni önce (≤ 20) */
    releaseNotes: () => db.query('SELECT version, released_at, i18n FROM release_notes ORDER BY released_at DESC LIMIT 20'),

    /** Ses listesi (≤ 20) */
    voices: () =>
      db.query('SELECT id, name, i18n, gender, preview_url FROM voices FORCE INDEX (ix_voices_sort) ORDER BY sort_order ASC, id ASC LIMIT 50'),

    /** @param {{ id: string, user_id: string, kind: string, text: string, screenshot_media_id: string | null, app_locale: string }} row */
    insertFeedback: (row) =>
      db.run(
        'INSERT INTO feedback (id, user_id, kind, text, screenshot_media_id, app_locale) VALUES (?, ?, ?, ?, ?, ?)',
        [row.id, row.user_id, row.kind, row.text, row.screenshot_media_id, row.app_locale],
      ),
  };
}

module.exports = { createContentRepository };
