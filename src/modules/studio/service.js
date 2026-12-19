'use strict';

const { randomUUID } = require('node:crypto');
const sharp = /** @type {typeof import('sharp').default} */ (/** @type {any} */ (require('sharp')));
const { AppError, notFound, unavailable } = require('../../core/errors');
const { extra } = require('../../config/env');
const { defineTask } = require('../tasks/service');
const { createStudioRepository } = require('./repository');

/** Token bedelleri (1 token ≈ 0,004 $ iç maliyet): görsel ≈ 0,04 $, video (Kling 2.6 Pro, sessiz) 0,35 $ / 5 sn */
const IMAGE_COST = 10;
/** Sohbetten istenen görsel üretilemezse mesajda kalan metin */
const CHAT_IMAGE_FAILED = 'Görsel üretilemedi. Harcanan hak iade edildi, lütfen tekrar deneyin.';
const TRANSFORM_COST = 10;
const VIDEO_COST_PER_5S = 90;
const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
const ENHANCE_MODEL = 'deepseek-v4-1-flash';
const ENHANCE_MAX_CHARS = 600;
const SIZES = { full: 1080, thumb: 320 };

/** Stil adı (user.locale → en); bilinmeyen dil İngilizce */
const STYLE_LABELS = {
  photoreal: { tr: 'Fotogerçekçi', en: 'Photorealistic', de: 'Fotorealistisch', fr: 'Photoréaliste', es: 'Fotorrealista', it: 'Fotorealistico', pt: 'Fotorrealista', ru: 'Фотореализм', ar: 'واقعي', ja: 'フォトリアル', ko: '실사', hi: 'फोटोरियलिस्टिक' },
  anime: { tr: 'Anime', en: 'Anime', de: 'Anime', fr: 'Anime', es: 'Anime', it: 'Anime', pt: 'Anime', ru: 'Аниме', ar: 'أنمي', ja: 'アニメ', ko: '애니메', hi: 'एनीमे' },
  '3d': { tr: '3D', en: '3D', de: '3D', fr: '3D', es: '3D', it: '3D', pt: '3D', ru: '3D', ar: 'ثلاثي الأبعاد', ja: '3D', ko: '3D', hi: '3D' },
  cartoon: { tr: 'Çizgi film', en: 'Cartoon', de: 'Cartoon', fr: 'Dessin animé', es: 'Dibujos animados', it: 'Cartoon', pt: 'Desenho animado', ru: 'Мультфильм', ar: 'كرتون', ja: 'カートゥーン', ko: '카툰', hi: 'कार्टून' },
  pixel: { tr: 'Piksel', en: 'Pixel art', de: 'Pixelkunst', fr: 'Pixel art', es: 'Pixel art', it: 'Pixel art', pt: 'Pixel art', ru: 'Пиксель-арт', ar: 'بيكسل', ja: 'ピクセルアート', ko: '픽셀 아트', hi: 'पिक्सेल आर्ट' },
  sketch: { tr: 'Çizim', en: 'Sketch', de: 'Skizze', fr: 'Croquis', es: 'Boceto', it: 'Schizzo', pt: 'Esboço', ru: 'Набросок', ar: 'رسم', ja: 'スケッチ', ko: '스케치', hi: 'स्केच' },
};

/** Dönüştürme istemleri (modele giden metin sabit İngilizce) */
const STYLE_PROMPTS = {
  photoreal: 'Redraw this image as a photorealistic photograph with natural lighting and fine detail',
  anime: 'Redraw this image in a vibrant anime illustration style',
  '3d': 'Redraw this image as a polished 3D render with soft studio lighting',
  cartoon: 'Redraw this image in a playful cartoon style with bold outlines and flat colors',
  pixel: 'Redraw this image as retro pixel art',
  sketch: 'Redraw this image as a detailed pencil sketch',
};
const SIMILARITY_PROMPTS = {
  low: 'Take creative liberty; keep only the general idea of the original.',
  medium: 'Keep the main composition and subject recognisable.',
  high: 'Stay very close to the original composition, subject and colors.',
};

const TOOL_HINTS = {
  image_generator: 'a text-to-image generator',
  video_generator: 'a text-to-video generator (include camera movement and motion)',
  image_transformer: 'an image style transformer',
};

/** @param {string | null | undefined} styleKey @param {string} locale */
function styleLabel(styleKey, locale) {
  const m = styleKey ? /** @type {Record<string, Record<string, string>>} */ (STYLE_LABELS)[styleKey] : null;
  if (!m) return null;
  return m[String(locale || 'en').slice(0, 2).toLowerCase()] ?? m.en;
}

const iso = (d) => new Date(d).toISOString();
/** Üretilen görsel baytları → sınıflandırıcıya giden data URL @param {Buffer} buf */
const dataUrl = (buf) => `data:image/png;base64,${buf.toString('base64')}`;

/**
 * AI Studio görsel araçları: görsel üret, dönüştür, video üret, istem iyileştir; üretilen medyanın detayı, kütüphaneye
 * kaydetme, iş iptali. Uzun işler şablonun iş kuyruğunda (BE-29). register.js `deps.studio` olarak kaydeder.
 * @param {import('../../container').Container} deps
 */
function createService(deps) {
  const repo = createStudioRepository(deps.db);
  const { storage, logger } = deps;

  /** Kart (GeneratedMedia) — tek yerde @param {any} row @param {string} [locale] */
  function cardOf(row, locale) {
    const variations = Array.isArray(row.variation_paths) ? row.variation_paths : [];
    return {
      id: row.id,
      kind: row.kind,
      prompt: row.prompt,
      style_label: styleLabel(row.style_key, locale ?? 'en'),
      aspect_ratio: row.aspect_ratio,
      token_cost: row.token_cost,
      url: storage.url(row.path_full),
      thumb_url: storage.url(row.path_thumb),
      variation_urls: variations.map((p) => storage.url(p)),
      is_saved: Boolean(row.is_saved),
      project_id: row.project_id ?? null,
      duration_sec: row.duration_sec ?? null,
      tool: row.tool,
      created_at: iso(row.created_at),
    };
  }

  /** İş başarısız / iptal: token iadesi tek sefer (atomik hak) @param {{ id: string }} user @param {string} taskId @param {any} input */
  async function refundOnce(user, taskId, input) {
    if (!(await repo.claimRefund(taskId))) return;
    const cost = Number(input?.cost ?? 0);
    // token (Pro) ya da ücretsiz hak (launch'taki nonce ile yazıldı) geri verilir
    await deps.wallet.refund(user, cost, { reason: 'studio_refund', refId: taskId, quotaRef: input?.nonce });
  }

  /** Dosya yolları iş kimliğinden türetilir (yetim temizliği de aynı yolları bilir) @param {string} kind @param {string} taskId */
  const pathsFor = (kind, taskId) => (kind === 'video'
    ? { full: `studio/videos/${taskId}.mp4`, thumb: `studio/videos/${taskId}-${SIZES.thumb}.webp` }
    : { full: `studio/images/${taskId}-${SIZES.full}.webp`, thumb: `studio/images/${taskId}-${SIZES.thumb}.webp` });

  /** Anahtar kontrolü token harcanmadan önce (BE-14) */
  function requireAi() {
    if (!extra('OPENROUTER_API_KEY')) throw unavailable('Yapay zekâ servisi yapılandırılmamış', 'AI_NOT_CONFIGURED');
  }

  /** Kullanıcının medyası; yoksa 404 @param {any} user @param {string | null | undefined} id */
  async function ownedMedia(user, id) {
    if (!id) return null;
    const m = await deps.media.owned(user, id);
    if (!m) throw new AppError(404, 'MEDIA_NOT_FOUND', 'Medya bulunamadı');
    return m;
  }

  /**
   * Token hemen harcanır (402) → kuyruğa yazılır → StudioJob.
   * @param {any} user @param {string} kind iş türü @param {Record<string, any>} job
   */
  async function launch(user, kind, job) {
    const nonce = randomUUID();
    // ücretsiz kullanıcı token harcamaz, job.quota hakkından düşer (null → yalnız Pro); Pro token öder
    const free = await deps.wallet.useFree(user, job.quota, { refId: nonce });
    const cost = free ? 0 : job.cost;
    await deps.wallet.spend(user, cost, { reason: job.reason, refId: nonce });
    let queued;
    try {
      queued = await deps.tasks.enqueue(user, kind, { ...job.input, nonce, cost }, { etaS: job.etaS });
    } catch (err) {
      await deps.wallet.refund(user, cost, { reason: 'studio_refund', refId: nonce });
      throw err;
    }
    return {
      task_id: queued.task_id,
      status: queued.status,
      eta_s: queued.eta_s,
      tool: job.tool,
      token_cost: cost,
      prompt: job.prompt,
      style_label: styleLabel(job.styleKey, user.locale),
      aspect_ratio: job.aspectRatio,
    };
  }

  /** Görsel baytlarını 1080 / 320 WebP yapıp CDN'e yazar @param {Buffer} buf @param {string} taskId */
  async function storeImage(buf, taskId) {
    const p = pathsFor('image', taskId);
    let full;
    let thumb;
    try {
      const base = sharp(buf, { failOn: 'error' }).rotate();
      full = await base.clone().resize({ width: SIZES.full, height: SIZES.full, fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
      thumb = await base.clone().resize({ width: SIZES.thumb, height: SIZES.thumb, fit: 'inside', withoutEnlargement: true }).webp({ quality: 75 }).toBuffer();
    } catch {
      throw new AppError(502, 'AI_UPSTREAM_ERROR', 'Üretilen görsel işlenemedi');
    }
    await Promise.all([storage.put(p.full, full, 'image/webp'), storage.put(p.thumb, thumb, 'image/webp')]);
    return p;
  }

  /** Satır + sayaç tek transaction; hata olursa yüklenen dosyalar silinir
   * @param {{ id: string }} user @param {Record<string, any>} row @param {{ full: string, thumb: string }} paths */
  async function commitMedia(user, row, paths) {
    try {
      await deps.db.tx(async (conn) => {
        await repo.insert(row, conn);
        if (row.kind === 'image') await deps.profile.bump(user.id, 'image_count', 1, conn);
      });
    } catch (err) {
      await Promise.all([storage.remove(paths.full), storage.remove(paths.thumb)]).catch(() => {});
      throw err;
    }
  }

  /**
   * Görev işleyicisi sarmalayıcısı: iş kimliğini bulur, iptal denetimi (`check`) sağlar, hata olursa iade eder.
   * @param {(c: { taskId: string, check: () => Promise<void>, stage: (n: string, p: number) => Promise<void>, input: any, user: { id: string } }) => Promise<unknown>} fn
   */
  const taskHandler = (fn) => async ({ input, user, stage }) => {
    const task = await repo.findTaskByNonce(user.id, input.nonce);
    if (!task) throw new Error('studio: iş kaydı bulunamadı');
    const check = async () => {
      const t = await repo.taskStatus(task.id);
      if (!t || t.status === 'failed') throw new AppError(409, 'CANCELLED', 'İş iptal edildi');
    };
    try {
      await check();
      return await fn({ taskId: task.id, check, stage, input, user });
    } catch (err) {
      await refundOnce(user, task.id, input).catch((e) => logger.error('studio_refund_failed', { taskId: task.id, err: String(e) }));
      // sohbetten istenen görsel: bekleyen eki kaldır, mesajı hata metniyle güncelle
      if (input?.chat_message_id) {
        await deps.db.query('UPDATE chat_messages SET attachments = NULL, content = ? WHERE id = ? AND user_id = ?',
          [CHAT_IMAGE_FAILED, input.chat_message_id, user.id]).catch((e) => logger.error('chat_image_fail_mark', { err: String(e) }));
      }
      throw err;
    }
  };

  defineTask('studio.image', taskHandler(async ({ taskId, check, stage, input, user }) => {
    await stage('generating', 10);
    const ref = await ownedMedia(user, input.reference_media_id).catch(() => null);
    const buf = await deps.models.image({ prompt: input.prompt, aspectRatio: input.aspect_ratio, referenceImage: ref?.url });
    await check();
    await stage('safety', 75);
    await deps.moderation.checkOutput(user, { tool: 'image_generator', prompt: input.prompt, imageUrl: dataUrl(buf) });
    await stage('saving', 85);
    const paths = await storeImage(buf, taskId);
    const id = randomUUID();
    await commitMedia(user, { id, user_id: user.id, kind: 'image', tool: 'image_generator', prompt: input.prompt,
      aspect_ratio: input.aspect_ratio, token_cost: input.cost, path_full: paths.full, path_thumb: paths.thumb,
      source_media_id: ref?.id ?? null, task_id: taskId }, paths);
    if (input.chat_message_id) {
      await deps.db.query('UPDATE chat_messages SET attachments = ? WHERE id = ? AND user_id = ?', [JSON.stringify([{
        id, name: String(input.prompt).slice(0, 120), kind: 'image', size_bytes: 0, page_count: null, duration_ms: null,
        url: storage.url(paths.full), thumb_url: storage.url(paths.thumb), mime_type: 'image/webp', media_id: id,
        width: 0, height: 0, blurhash: null,
      }]), input.chat_message_id, user.id]);
    }
    return { media_id: id };
  }));

  defineTask('studio.transform', taskHandler(async ({ taskId, check, stage, input, user }) => {
    await stage('reading', 10);
    const src = await ownedMedia(user, input.media_id);
    await check();
    await stage('generating', 30);
    const buf = await deps.models.image({ prompt: input.prompt, aspectRatio: input.aspect_ratio, referenceImage: src?.url });
    await check();
    await stage('safety', 75);
    await deps.moderation.checkOutput(user, { tool: 'image_transformer', prompt: input.prompt, imageUrl: dataUrl(buf) });
    await stage('saving', 85);
    const paths = await storeImage(buf, taskId);
    const id = randomUUID();
    await commitMedia(user, { id, user_id: user.id, kind: 'image', tool: 'image_transformer', prompt: input.prompt,
      style_key: input.style, aspect_ratio: input.aspect_ratio, token_cost: input.cost, path_full: paths.full,
      path_thumb: paths.thumb, source_media_id: src?.id ?? null, task_id: taskId }, paths);
    return { media_id: id };
  }));

  defineTask('studio.video', taskHandler(async ({ taskId, check, stage, input, user }) => {
    await stage('queued_upstream', 10);
    const start = await ownedMedia(user, input.start_media_id).catch(() => null);
    await stage('generating', 30);
    const mp4 = await deps.models.video({ prompt: input.prompt, durationSec: input.duration_sec, aspectRatio: input.aspect_ratio,
      motion: input.motion, startImageUrl: start?.url });
    if (mp4.length > MAX_VIDEO_BYTES) throw new AppError(502, 'AI_UPSTREAM_ERROR', 'Video çok büyük');
    await check();
    await stage('saving', 85);
    const paths = pathsFor('video', taskId);
    // Geçit küçük resim döndürmez, ffmpeg yok → en-boy oranında nötr kare
    const [w, h] = String(input.aspect_ratio).split(':').map(Number);
    const thumb = await sharp({ create: { width: SIZES.thumb, height: Math.max(1, Math.round((SIZES.thumb * h) / w)), channels: 3, background: '#1b1b1f' } })
      .webp({ quality: 60 }).toBuffer();
    await Promise.all([storage.put(paths.full, mp4, 'video/mp4'), storage.put(paths.thumb, thumb, 'image/webp')]);
    const id = randomUUID();
    await commitMedia(user, { id, user_id: user.id, kind: 'video', tool: 'video_generator', prompt: input.prompt,
      aspect_ratio: input.aspect_ratio, token_cost: input.cost, path_full: paths.full, path_thumb: paths.thumb,
      duration_sec: input.duration_sec, source_media_id: start?.id ?? null, task_id: taskId }, paths);
    return { media_id: id };
  }));

  return {
    /** POST /studio/images @param {any} user @param {{ prompt: string, aspect_ratio: string, reference_media_id?: string | null }} input */
    async createStudioImages(user, input) {
      const ref = await ownedMedia(user, input.reference_media_id);
      requireAi();
      await deps.moderation.checkInput(user, { tool: 'image_generator', prompt: input.prompt, imageUrl: ref?.url });
      return launch(user, 'studio.image', {
        cost: IMAGE_COST, quota: 'image', reason: 'studio_image', etaS: 25, tool: 'image_generator', prompt: input.prompt, styleKey: null,
        aspectRatio: input.aspect_ratio,
        input: { prompt: input.prompt, aspect_ratio: input.aspect_ratio, reference_media_id: input.reference_media_id ?? null },
      });
    },

    /** Sohbetten görsel: görsel hakkı / token düşülür, iş bitince `chatMessageId` mesajının eki doldurulur
     * @param {any} user @param {{ prompt: string, chatMessageId: string }} input */
    async startChatImage(user, input) {
      requireAi();
      await deps.moderation.checkInput(user, { tool: 'chat_image', prompt: input.prompt });
      return launch(user, 'studio.image', {
        cost: IMAGE_COST, quota: 'image', reason: 'chat_image', etaS: 25, tool: 'image_generator', prompt: input.prompt, styleKey: null,
        aspectRatio: '1:1',
        input: { prompt: input.prompt, aspect_ratio: '1:1', reference_media_id: null, chat_message_id: input.chatMessageId },
      });
    },

    /** POST /studio/transforms @param {any} user @param {{ media_id: string, style: string, similarity: string }} input */
    async createStudioTransforms(user, input) {
      const src = await ownedMedia(user, input.media_id);
      requireAi();
      // istem uygulamanın sabit stil şablonu; yüklenen fotoğraf denetlenir
      await deps.moderation.checkInput(user, { tool: 'image_transformer', imageUrl: src?.url, userText: false });
      const prompt = `${/** @type {Record<string, string>} */ (STYLE_PROMPTS)[input.style]}. ${/** @type {Record<string, string>} */ (SIMILARITY_PROMPTS)[input.similarity]}`;
      return launch(user, 'studio.transform', {
        cost: TRANSFORM_COST, quota: 'image_transform', reason: 'studio_transform', etaS: 25, tool: 'image_transformer', prompt, styleKey: input.style,
        aspectRatio: '1:1',
        input: { media_id: input.media_id, style: input.style, similarity: input.similarity, prompt, aspect_ratio: '1:1' },
      });
    },

    /** POST /studio/videos @param {any} user @param {{ prompt: string, duration_sec: number, aspect_ratio: string, motion: string, start_media_id?: string | null }} input */
    async createStudioVideos(user, input) {
      const start = await ownedMedia(user, input.start_media_id);
      if (!extra('FAL_KEY')) throw unavailable('Video servisi yapılandırılmamış', 'VIDEO_NOT_CONFIGURED');
      await deps.moderation.checkInput(user, { tool: 'video_generator', prompt: input.prompt, imageUrl: start?.url });
      return launch(user, 'studio.video', {
        cost: VIDEO_COST_PER_5S * (input.duration_sec / 5), quota: null, reason: 'studio_video', etaS: 90, tool: 'video_generator',
        prompt: input.prompt, styleKey: null, aspectRatio: input.aspect_ratio,
        input: { prompt: input.prompt, duration_sec: input.duration_sec, aspect_ratio: input.aspect_ratio, motion: input.motion,
          start_media_id: input.start_media_id ?? null },
      });
    },

    /** POST /studio/prompts/enhance — ücretsiz, senkron @param {any} user @param {{ prompt: string, tool: string }} input */
    async createStudioPromptsEnhance(user, input) {
      const model = await deps.models.resolve(ENHANCE_MODEL);
      const lang = String(user.locale || 'en').slice(0, 2).toLowerCase();
      const system = `You rewrite prompts for ${/** @type {Record<string, string>} */ (TOOL_HINTS)[input.tool]}. Enrich the user's prompt with `
        + `concrete visual detail (subject, lighting, composition, style) without changing its intent. Reply ONLY with the improved `
        + `prompt, in the language with ISO code "${lang}", at most ${ENHANCE_MAX_CHARS} characters, no quotes or explanations.`;
      const r = await deps.models.chat({ model, system, messages: [{ role: 'user', content: input.prompt }], maxTokens: 400 });
      const text = r.content.replace(/^["'\s]+|["'\s]+$/g, '').slice(0, ENHANCE_MAX_CHARS);
      return { prompt: text };
    },

    /** GET /media/:id @param {any} user @param {{ id: string }} input */
    async getMedia(user, input) {
      const row = await repo.find(user.id, input.id);
      if (!row) throw notFound('Medya bulunamadı');
      return cardOf(row, user.locale);
    },

    /** POST /media/:id/save — idempotent @param {any} user @param {{ id: string }} input */
    async saveMedia(user, input) {
      if (!(await repo.markSaved(user.id, input.id))) throw notFound('Medya bulunamadı');
      return null;
    },

    /** POST /jobs/:id/cancel — bitmiş işte idempotent @param {any} user @param {{ id: string }} input */
    async cancelJobs(user, input) {
      const task = await repo.findTask(user.id, input.id);
      if (!task) throw notFound('İş bulunamadı');
      if (!(await repo.cancelTask(task.id))) return null;
      // iptalden hemen önce sonuç yazıldıysa token iade edilmez
      if (!(await repo.hasMediaForTask(task.id))) await refundOnce(user, task.id, task.input);
      return null;
    },

    // ---- diğer modüller için ----

    /** @param {any} user @param {number} [limit] */
    async recent(user, limit = 20) {
      const rows = await repo.recent(user.id, Math.min(Math.max(limit, 1), 50));
      return rows.map((r) => cardOf(r, user.locale));
    },

    /** @param {any} user @param {string} projectId @param {number} [limit] */
    async listByProject(user, projectId, limit = 20) {
      const rows = await repo.listByProject(user.id, projectId, Math.min(Math.max(limit, 1), 50));
      return rows.map((r) => cardOf(r, user.locale));
    },

    /** @param {any} user @param {string} q @param {number} [limit] */
    async search(user, q, limit = 20) {
      const term = String(q ?? '').trim().slice(0, 100);
      if (term.length < 2) return [];
      const rows = await repo.search(user.id, term, Math.min(Math.max(limit, 1), 50));
      return rows.map((r) => cardOf(r, user.locale));
    },

    cardOf,

    /** Worker (jobs.js): başarısız işlerin yarım dosyalarını siler, iade edilmemişleri iade eder */
    async cleanupFailed() {
      const rows = await repo.recentFailedTasks();
      let removed = 0;
      for (const t of rows) {
        if (await repo.hasMediaForTask(t.id)) continue;
        const kind = t.kind === 'studio.video' ? 'video' : 'image';
        const p = pathsFor(kind, t.id);
        await Promise.all([storage.remove(p.full), storage.remove(p.thumb)]).catch((err) =>
          logger.warn('studio_orphan_remove_failed', { id: t.id, err: String(err) }));
        removed += 1;
        const input = typeof t.input === 'string' ? JSON.parse(t.input) : t.input;
        await refundOnce({ id: t.user_id }, t.id, input).catch(() => {});
      }
      return { checked: rows.length, removed };
    },
  };
}

module.exports = { createService };
