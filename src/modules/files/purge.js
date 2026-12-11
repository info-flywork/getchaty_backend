'use strict';

/**
 * Hesap kalıcı silinirken kullanıcının dosyalarını CDN'den siler (satırlar users cascade ile gider).
 * @param {{ id: string }} user @param {import('../../container').Container} deps
 */
exports.onPurge = async (user, deps) => {
  const rows = await deps.db.query('SELECT path FROM user_files WHERE user_id = ?', [user.id]);
  for (const r of rows) await deps.storage.remove(r.path);
};
