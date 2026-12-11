'use strict';

/**
 * Katalogdaki upstream_model'leri OpenRouter'ın herkese açık listesiyle (anahtarsız) karşılaştırır; listede olmayanı
 * is_active = 0 yapar ve raporlar. Tekrar çalıştırılabilir:  npm run sync:models
 */
const { getConfig } = require('../src/config/env');
const { createDb } = require('../src/config/db');

const LIST_URL = 'https://openrouter.ai/api/v1/models';

/**
 * @param {import('../src/config/db').Db} db @param {Set<string>} known OpenRouter model kimlikleri
 * @returns {Promise<string[]>} pasifleştirilen model kimlikleri
 */
async function deactivateMissing(db, known) {
  const rows = await db.query('SELECT id, upstream_model FROM ai_models WHERE is_active = 1');
  const missing = rows.filter((r) => !known.has(r.upstream_model)).map((r) => r.id);
  if (missing.length) await db.run('UPDATE ai_models SET is_active = 0 WHERE id IN (?)', [missing]);
  return missing;
}

async function main() {
  const res = await fetch(LIST_URL, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`OpenRouter listesi alınamadı (HTTP ${res.status})`);
  const json = /** @type {any} */ (await res.json());
  const known = new Set((json.data ?? []).map((/** @type {any} */ m) => m.id));
  const db = createDb(getConfig());
  try {
    const off = await deactivateMissing(db, known);
    console.log(off.length ? `Pasifleştirildi (${off.length}): ${off.join(', ')}` : 'Tüm modeller listede.');
  } finally {
    await db.close();
  }
}

if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });

module.exports = { deactivateMissing };
