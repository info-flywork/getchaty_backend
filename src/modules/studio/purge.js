'use strict';

/**
 * Hesap kalıcı silinirken üretilen medyanın CDN dosyalarını siler (satırlar users cascade ile gider).
 * @param {{ id: string }} user @param {import('../../container').Container} deps
 */
exports.onPurge = async (user, deps) => {
  const rows = await deps.db.query('SELECT path_full, path_thumb, variation_paths FROM generated_media WHERE user_id = ?', [user.id]);
  for (const r of rows) {
    const paths = [r.path_full, r.path_thumb, ...(Array.isArray(r.variation_paths) ? r.variation_paths : [])];
    await Promise.all(paths.map((p) => deps.storage.remove(p)));
  }
};
