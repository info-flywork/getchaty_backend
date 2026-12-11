'use strict';

/**
 * Katalog asistan kapakları + hazır kapaklar: backend/seed/assets/ altındaki görselleri 1080 + 320 WebP yapıp
 * <MEDIA_PREFIX>/seed/ klasörüne yükler; assistants.cover_url / cover_thumb_url alanlarını günceller. Tekrar
 * çalıştırılabilir:  npm run seed:assistants
 *
 * Dosya adı eşlemesi: seed/assets/as_1.jpg → katalog asistanı as_1; seed/assets/cover_c1.jpg → hazır kapak c1
 * (Flutter'daki assets/images/img_assistant_card_*.jpg, img_img*.jpg dosyalarının kopyaları).
 */
const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = /** @type {typeof import('sharp').default} */ (/** @type {any} */ (require('sharp')));
const { getConfig } = require('../src/config/env');
const { createDb } = require('../src/config/db');
const { createStorage } = require('../src/core/storage');

const ASSETS = path.resolve(__dirname, '../seed/assets');

/**
 * @param {{ db: import('../src/config/db').Db, storage: import('../src/core/storage').Storage, dir?: string }} o
 * @returns {Promise<string[]>} işlenen dosya adları
 */
async function uploadSeedAssets({ db, storage, dir = ASSETS }) {
  const names = (await fs.readdir(dir).catch(() => [])).filter((n) => /\.(jpe?g|png|webp)$/i.test(n)).sort();
  const done = [];
  for (const file of names) {
    const stem = path.parse(file).name;
    const preset = /^cover_(.+)$/.exec(stem);
    const input = await fs.readFile(path.join(dir, file));
    const base = sharp(input, { failOn: 'error' }).rotate();
    const key = preset ? `seed/assistant_cover_${preset[1]}` : `seed/assistant_${stem}`;
    const [full, thumb] = await Promise.all([
      base.clone().resize(1080, 1080, { fit: 'cover' }).webp({ quality: 82 }).toBuffer(),
      base.clone().resize(320, 320, { fit: 'cover' }).webp({ quality: 78 }).toBuffer(),
    ]);
    const [fullUrl, thumbUrl] = await Promise.all([
      storage.put(`${key}-1080.webp`, full, 'image/webp'),
      storage.put(`${key}-320.webp`, thumb, 'image/webp'),
    ]);
    if (preset) {
      await db.run('INSERT INTO assistant_cover_presets (id, path, sort_order) VALUES (?, ?, 0) ON DUPLICATE KEY UPDATE path = VALUES(path)',
        [preset[1], `${key}-1080.webp`]);
    } else {
      await db.run('UPDATE assistants SET cover_url = ?, cover_thumb_url = ? WHERE id = ? AND user_id IS NULL', [fullUrl, thumbUrl, stem]);
    }
    done.push(file);
  }
  return done;
}

async function main() {
  const config = getConfig();
  const db = createDb(config);
  try {
    const done = await uploadSeedAssets({ db, storage: createStorage(config) });
    console.log(done.length ? `Yüklendi (${done.length}): ${done.join(', ')}` : `${ASSETS} altında görsel yok.`);
  } finally {
    await db.close();
  }
}

if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });

module.exports = { uploadSeedAssets };
