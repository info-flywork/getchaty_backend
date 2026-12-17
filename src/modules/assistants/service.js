'use strict';

const { randomUUID } = require('node:crypto');
// sharp CJS'de fonksiyonun kendisini verir; tip tanımı ESM varsayılan dışa aktarımı
const sharp = /** @type {typeof import('sharp').default} */ (/** @type {any} */ (require('sharp')));
const { AppError, conflict, notFound } = require('../../core/errors');
const { defineTask } = require('../tasks/service');
const { createAssistantsRepository, USER_LIMIT } = require('./repository');

/** Kapak üretiminin token bedeli */
const COVER_TOKEN_COST = 10;
/** Deneme modunda varsayılan model */
const DEFAULT_TEST_MODEL = 'gpt-5-4-nano'; // ücretsiz katmana açık hızlı model
/** Bilgi dosyası metinlerinin deneme isteminde toplam üst sınırı (karakter) */
const FILES_TEXT_MAX = 30_000;
/** Kapak ucunun işi beklediği en uzun süre / yoklama aralığı (ms) */
const COVER_WAIT_MAX = 55_000;
const COVER_POLL_MS = 250;
const SIZES = { full: 1080, thumb: 320 };

/** Katalog dili: user.locale'in ilk iki harfi (zh-CN → zh); geçersizse en */
const localeOf = (/** @type {any} */ user) => {
  const l = String(user?.locale || 'en').slice(0, 2).toLowerCase();
  return /^[a-z]{2}$/.test(l) ? l : 'en';
};

/** mysql2 JSON sütununu çözmüş olabilir ya da metin verebilir @param {unknown} v @returns {string[]} */
const startersOf = (v) => {
  const a = typeof v === 'string' ? JSON.parse(v) : v;
  return Array.isArray(a) ? a.map(String) : [];
};

/** Kapak üretim işi: görsel üret (1:1) → 1080 + 320 WebP → CDN + media satırı; hata → token iadesi */
defineTask('assistants.cover', async ({ input, user, deps }) => {
  const repo = createAssistantsRepository(deps.db);
  const { storage } = deps;
  const { id } = input;
  try {
    const prompt = [
      'Create a square, modern, friendly cover illustration for an AI assistant.',
      `Assistant name: "${input.name}".`,
      input.description ? `What it does: "${input.description}".` : '',
      'Style: clean flat illustration, soft gradients, centered subject, vibrant colors. No text, no letters, no logos, no watermark.',
    ].filter(Boolean).join(' ');
    const raw = await deps.models.image({ prompt, aspectRatio: '1:1' });
    const base = sharp(raw, { failOn: 'error' }).rotate();
    const [full, thumb] = await Promise.all([
      base.clone().resize(SIZES.full, SIZES.full, { fit: 'cover' }).webp({ quality: 82 }).toBuffer({ resolveWithObject: true }),
      base.clone().resize(SIZES.thumb, SIZES.thumb, { fit: 'cover' }).webp({ quality: 78 }).toBuffer(),
    ]).catch(() => { throw new AppError(502, 'AI_UPSTREAM_ERROR', 'Üretilen görsel işlenemedi'); });
    const now = new Date();
    const dir = `covers/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const paths = { full: `${dir}/${id}-${SIZES.full}.webp`, thumb: `${dir}/${id}-${SIZES.thumb}.webp` };
    const [url, thumbUrl] = await Promise.all([
      storage.put(paths.full, full.data, 'image/webp'),
      storage.put(paths.thumb, thumb, 'image/webp'),
    ]);
    await repo.insertCoverMedia({ id, userId: user.id, full: paths.full, thumb: paths.thumb, width: full.info.width,
      height: full.info.height, bytes: full.data.length });
    return { url, thumb_url: thumbUrl, media_id: id };
  } catch (err) {
    await deps.wallet.refund(user, COVER_TOKEN_COST, { reason: 'assistant_cover_failed', refId: id }).catch((e) =>
      deps.logger.warn('assistant_cover_refund_failed', { err: String(e) }));
    // Görev tablosu 5xx ayrıntısını gizler; durum / kod sonucun içinde istek ucuna taşınır
    const e = /** @type {any} */ (err);
    return { failure: { status: e?.status ?? 502, code: e?.code ?? 'AI_UPSTREAM_ERROR', message: String(e?.message ?? 'Kapak üretilemedi') } };
  }
});

/**
 * Asistanlar: herkese açık katalog (tohum) + kullanıcının kendi asistanları; kapak seçenekleri, yapay zekâ kapak üretimi, kaydetmeden deneme, oluşturma (Pro). register.js `deps.assistants` olarak kaydeder.
 * @param {import('../../container').Container} deps
 */
function createService(deps) {
  const repo = createAssistantsRepository(deps.db);
  const { storage } = deps;

  /** @param {any} row → FileItem (files modülündeki şekille aynı) */
  const fileItem = (row) => ({
    id: row.id,
    name: row.name,
    kind: row.kind,
    size_bytes: row.size_bytes,
    page_count: row.page_count ?? null,
    duration_ms: row.duration_ms ?? null,
    url: storage.url(row.path),
    thumb_url: row.path_thumb ? storage.url(row.path_thumb) : null,
    mime_type: row.mime_type,
    media_id: row.id,
    width: 0,
    height: 0,
    blurhash: null,
  });

  /** Kendi asistanları dosyalarıyla birlikte Assistant şekline çevirir (dosyalar tek toplu sorgu) @param {any[]} rows */
  async function withFiles(rows) {
    const files = await repo.filesOf(rows.map((r) => r.id));
    /** @type {Map<string, any[]>} */
    const byAssistant = new Map();
    for (const f of files) byAssistant.set(f.assistant_id, [...(byAssistant.get(f.assistant_id) ?? []), f]);
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      cover_url: r.cover_url ?? null,
      cover_thumb_url: r.cover_thumb_url ?? null,
      category: r.category,
      is_mine: true,
      instructions: r.instructions ?? null,
      model_id: r.model_id ?? null,
      model_name: r.model_name ?? null,
      starters: startersOf(r.starters),
      knowledge_files: (byAssistant.get(r.id) ?? []).map(fileItem),
    }));
  }

  /**
   * Kapak adresi: yalnızca uygulamanın CDN klasöründen (hazır kapak, üretilen kapak, yüklenen görsel); küçük resim
   * preset'ten ya da kullanıcının medya satırından bulunur.
   * @param {any} user @param {string | null | undefined} url
   * @returns {Promise<{ coverUrl: string | null, coverThumbUrl: string | null }>}
   */
  async function resolveCover(user, url) {
    if (!url) return { coverUrl: null, coverThumbUrl: null };
    const base = storage.url('');
    const key = url.startsWith(base) ? url.slice(base.length) : '';
    if (!/^[A-Za-z0-9][A-Za-z0-9/_.-]{0,250}$/.test(key) || key.includes('..')) {
      throw new AppError(422, 'INVALID_COVER', 'Kapak adresi geçersiz');
    }
    if (await repo.hasPreset(key)) return { coverUrl: url, coverThumbUrl: storage.url(key.replace(/-1080\.webp$/, '-320.webp')) };
    const m = await repo.mediaThumb(user.id, key);
    return { coverUrl: url, coverThumbUrl: m ? storage.url(m.path_thumb) : null };
  }

  /** Bilgi dosyaları kullanıcının mı (değilse 404 FILE_NOT_FOUND); tekilleştirilmiş kimlikler
   * @param {any} user @param {{ media_id: string }[]} refs */
  async function ownedFiles(user, refs) {
    const ids = [...new Set(refs.map((r) => r.media_id))];
    const rows = await Promise.all(ids.map((id) => deps.files.owned(user, id)));
    return rows.map((row) => {
      if (!row) throw notFound('Dosya bulunamadı', 'FILE_NOT_FOUND');
      return row;
    });
  }

  return {
    /** GET /assistants — kendi asistanlarım (yeni önce) + katalog (kullanıcının dilinde); ≤ 3 sorgu
     * @param {any} user */
    async listAssistants(user) {
      const locale = localeOf(user);
      // katalog herkes için aynı (dil başına) → önbellekli; kullanıcıya özel yalnızca mine + dosyalar
      const [mine, catalog] = await Promise.all([
        repo.mine(user.id),
        deps.cache.wrap(`assistants:catalog:${locale}`, 300, () => repo.catalog(locale), ['assistants:catalog']),
      ]);
      const own = await withFiles(mine);
      const shared = catalog.map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
        cover_url: r.cover_url ?? null,
        cover_thumb_url: r.cover_thumb_url ?? null,
        category: r.category,
        is_mine: false,
        instructions: null,
        model_id: null,
        model_name: null,
        starters: startersOf(r.starters),
        knowledge_files: [],
      }));
      return { items: [...own, ...shared], next_cursor: null };
    },

    /** GET /assistants/covers — hazır kapaklar herkes için aynı → önbellekli */
    async listAssistantsCovers() {
      return deps.cache.wrap('assistants:covers', 300, async () => {
        const rows = await repo.presets();
        return { items: rows.map((r) => storage.url(r.path)) };
      }, ['assistants:covers']);
    },

    /**
     * POST /assistants/covers/generate — token düşer → görsel üret (1:1) → 1080 + 320 WebP → CDN + media satırı;
     * herhangi bir adım patlarsa token iade edilir.
     * @param {any} user @param {{ name: string, description: string }} input
     */
    async createAssistantsCoversGenerate(user, input) {
      const id = randomUUID();
      await deps.wallet.spend(user, COVER_TOKEN_COST, { reason: 'assistant_cover', refId: id });
      let queued;
      try {
        queued = await deps.tasks.enqueue(user, 'assistants.cover', { id, name: input.name, description: input.description });
      } catch (err) {
        await deps.wallet.refund(user, COVER_TOKEN_COST, { reason: 'assistant_cover_failed', refId: id }).catch(() => {});
        throw err;
      }
      // Sözleşme eşzamanlı { url } bekler: iş kuyrukta çalışır, uç bitmesini sınırlı süre bekler
      for (let i = 0; i < COVER_WAIT_MAX / COVER_POLL_MS; i += 1) {
        const job = await deps.tasks.get(user, queued.task_id);
        if (job.status === 'done') {
          const out = /** @type {any} */ (job.result);
          if (out?.failure) throw new AppError(out.failure.status, out.failure.code, out.failure.message);
          return out;
        }
        if (job.status === 'failed') throw new AppError(502, 'AI_UPSTREAM_ERROR', job.error || 'Kapak üretilemedi');
        await new Promise((ok) => setTimeout(ok, COVER_POLL_MS));
      }
      throw new AppError(504, 'TIMEOUT', 'Kapak üretimi uzun sürdü, tekrar dene');
    },

    /**
     * POST /assistants/test — kaydetmeden deneme: sistem istemi = talimat + bilgi dosyası metinleri (≤ 30 000 karakter).
     * @param {any} user @param {{ draft: { instructions?: string | null, model_id?: string | null, knowledge_files: { media_id: string }[] }, question: string }} input
     */
    async createAssistantsTest(user, input) {
      const { draft } = input;
      const model = await deps.models.resolve(draft.model_id || DEFAULT_TEST_MODEL);
      await deps.models.assertUsable(user, model);
      const files = await ownedFiles(user, draft.knowledge_files);
      let room = FILES_TEXT_MAX;
      const parts = draft.instructions?.trim() ? [draft.instructions.trim()] : [];
      for (const f of files) {
        if (room <= 0) break;
        const text = String(await deps.files.text(user, f.id)).slice(0, room);
        if (!text) continue;
        room -= text.length;
        parts.push(`--- ${f.name} ---\n${text}`);
      }
      const refId = randomUUID();
      const cost = await deps.wallet.chargeText(user, model, { reason: 'assistant_test', refId });
      let reply;
      try {
        reply = await deps.models.chat({ model, system: parts.join('\n\n') || undefined, messages: [{ role: 'user', content: input.question }] });
      } catch (err) {
        await deps.wallet.refund(user, cost, { reason: 'assistant_test_failed', refId }).catch((e) =>
          deps.logger.warn('assistant_test_refund_failed', { err: String(e) }));
        throw err;
      }
      return {
        id: randomUUID(),
        chat_id: '',
        role: 'assistant',
        content: reply.content,
        model_id: model.id,
        model_name: model.name,
        created_at: new Date().toISOString(),
        status: 'done',
        feedback: 'none',
        attachments: [],
        web_search: false,
        source_label: null,
        client_id: null,
      };
    },

    /**
     * POST /assistants — Pro. Doğrulamalar (limit, model, dosya sahipliği, kapak) → tek transaction: asistan + dosya
     * bağları + sayaç. Oluşturulan asistanı döner.
     * @param {any} user @param {import('zod').infer<typeof import('./schemas').CreateAssistantsBody>} input
     */
    async createAssistants(user, input) {
      const limitError = () => conflict(`En fazla ${USER_LIMIT} asistan oluşturabilirsin`, 'LIMIT_REACHED');
      if ((await repo.count(user.id)) >= USER_LIMIT) throw limitError();
      const model = input.model_id ? await deps.models.resolve(input.model_id) : null;
      const files = await ownedFiles(user, input.knowledge_files);
      const cover = await resolveCover(user, input.cover_url);
      const id = randomUUID();
      await deps.db.tx(async (conn) => {
        if ((await repo.count(user.id, conn)) >= USER_LIMIT) throw limitError();
        await repo.insert(user.id, {
          id,
          name: input.name,
          description: input.description,
          category: input.category,
          coverUrl: cover.coverUrl,
          coverThumbUrl: cover.coverThumbUrl,
          instructions: input.instructions?.trim() || null,
          modelId: model?.id ?? null,
          starters: input.starters,
          fileIds: files.map((f) => f.id),
        }, conn);
        await deps.profile.bump(user.id, 'assistant_count', 1, conn);
      });
      const [created] = await withFiles([/** @type {any} */ (await repo.findMine(user.id, id))]);
      return created;
    },
  };
}

module.exports = { createService, COVER_TOKEN_COST, FILES_TEXT_MAX };
