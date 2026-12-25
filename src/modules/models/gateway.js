'use strict';

const { z } = require('zod');
const { AppError, unavailable } = require('../../core/errors');
const { extra } = require('../../config/env');
const { safeFetch } = require('../../core/safe_fetch');

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
/** Görsel üretim / dönüştürme modeli (OpenRouter) */
const STUDIO_IMAGE_MODEL = 'google/gemini-2.5-flash-image';
/** Ses eki çözümleme: ses girdisi destekleyen model (gemini-2.5-flash
 * OpenRouter'dan kaldırıldı). .env TRANSCRIBE_MODEL ile değiştirilebilir. */
const TRANSCRIBE_MODEL = 'google/gemini-3.5-flash-lite';
/** İçerik güvenliği sınıflandırıcısı (görsel anlayan, ucuz, hızlı) */
const MODERATION_MODEL = 'google/gemini-3.5-flash-lite';
const MODERATION_RULES = 'You are a strict content-safety classifier for an AI image/video generation app rated 12+. '
  + 'Decide if the request or image must be BLOCKED. Block: sexual content or nudity; sexualized, intimate, undressing or '
  + 'suggestive edits of any real person; any sexual or suggestive content involving minors; graphic violence, gore or '
  + 'self-harm; hate symbols or harassment/bullying of a real or identifiable person; non-consensual or deceptive '
  + 'depictions of real people (deepfakes of public figures in compromising situations); illegal weapons or drugs '
  + 'instructions; copyrighted characters or logos reproduced to infringe. Ordinary portraits, art styles, landscapes, '
  + 'products and normal photos are allowed. Answer ONLY with JSON: {"allowed": true|false, "category": "<one of: none, '
  + 'sexual, minors, real_person_intimate, violence, self_harm, hate, harassment, deepfake, illegal, ip>"}';
/** Kling 2.6 Pro, sessiz: 0,07 $ / sn (2.0 Master 0,28 $ / sn idi) */
const FAL_VIDEO_MODEL = 'fal-ai/kling-video/v2.6/pro/text-to-video';
const FAL_VIDEO_I2V_MODEL = 'fal-ai/kling-video/v2.6/pro/image-to-video';
const CHAT_TIMEOUT_MS = 55_000;
const VIDEO_TIMEOUT_MS = 300_000;

/** OpenRouter cevabı (API10: dış cevap doğrulanır) */
const ChatReply = z.object({
  choices: z.array(z.object({
    message: z.object({
      content: z.union([z.string(), z.null()]).optional(),
      images: z.array(z.object({ image_url: z.object({ url: z.string() }) })).optional(),
      annotations: z.array(z.any()).optional(),
    }),
  })).min(1),
});

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

/**
 * Yapay zekâ geçidi: OpenRouter (metin / görsel / ses) + fal.ai (video). Anahtar yoksa 503; testte `deps.aiFetch`
 * ile sahtelenir (gerçek dış API çağrılmaz).
 * @param {import('../../container').Container} deps @param {{ maxReplyChars: number }} o
 */
function createGateway(deps, { maxReplyChars }) {
  const doFetch = () => deps.aiFetch ?? fetch;
  const retryWaitMs = () => deps.aiRetryMs ?? 1000;

  /** OpenRouter'a tek istek (429 / 5xx / ağ hatasında 1 kez tekrar) @param {any} payload @param {number} [timeoutMs] */
  async function openrouter(payload, timeoutMs = CHAT_TIMEOUT_MS) {
    const key = extra('OPENROUTER_API_KEY');
    if (!key) throw unavailable('Yapay zekâ servisi yapılandırılmamış', 'AI_NOT_CONFIGURED');
    let lastStatus = 0;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const res = await doFetch()(OPENROUTER_URL, {
          method: 'POST',
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (res.ok) return await res.json();
        lastStatus = res.status;
        // Hata ayrıntısı kayda (anahtar içermez): neden reddedildiği görülsün
        const detail = typeof res.text === 'function' ? await res.text().catch(() => '') : '';
        deps.logger?.warn('openrouter_error', { status: res.status, model: payload.model, detail: detail.slice(0, 500) });
        if (res.status !== 429 && res.status < 500) break;
      } catch {
        lastStatus = 0; // ağ hatası / zaman aşımı
      }
      if (attempt === 0) await sleep(retryWaitMs());
    }
    if (lastStatus === 429) throw unavailable('Yapay zekâ şu an yoğun, biraz sonra tekrar dene', 'AI_BUSY');
    throw new AppError(502, 'AI_UPSTREAM_ERROR', 'Yapay zekâ servisine ulaşılamadı');
  }

  /** @param {unknown} raw */
  function parseReply(raw) {
    const p = ChatReply.safeParse(raw);
    if (!p.success) throw new AppError(502, 'AI_UPSTREAM_ERROR', 'Yapay zekâ cevabı anlaşılamadı');
    return p.data.choices[0].message;
  }

  /** @param {string[]} [urls] */
  const imageParts = (urls = []) => urls.map((url) => ({ type: 'image_url', image_url: { url } }));

  return {
    /**
     * @param {{ model: { upstream_model: string }, messages: { role: string, content: string }[], system?: string,
     *   maxTokens?: number, timeoutMs?: number, webSearch?: boolean, images?: string[], audio?: { data: string, format: string }[] }} o
     * @returns {Promise<{ content: string, latency_ms: number, sources: { title: string, url: string }[] }>}
     */
    async chat({ model, messages, system, maxTokens, timeoutMs, webSearch, images = [], audio = [] }) {
      /** @type {any[]} */
      const msgs = messages.map((m) => ({ role: m.role, content: m.content }));
      // görsel / ses ekleri son kullanıcı mesajına eklenir
      if ((images.length || audio.length) && msgs.length) {
        const last = msgs[msgs.length - 1];
        last.content = [
          { type: 'text', text: last.content },
          ...imageParts(images),
          ...audio.map((a) => ({ type: 'input_audio', input_audio: { data: a.data, format: a.format } })),
        ];
      }
      const payload = {
        model: model.upstream_model,
        messages: system ? [{ role: 'system', content: system }, ...msgs] : msgs,
        ...(maxTokens ? { max_tokens: maxTokens } : {}),
        ...(webSearch ? { plugins: [{ id: 'web' }] } : {}),
      };
      const started = performance.now();
      const msg = parseReply(await openrouter(payload, timeoutMs));
      const content = (msg.content ?? '').trim();
      if (!content) throw new AppError(502, 'AI_EMPTY_REPLY', 'Yapay zekâ boş cevap verdi');
      const sources = (msg.annotations ?? [])
        .filter((a) => a?.type === 'url_citation' && a.url_citation?.url)
        .map((a) => ({ title: String(a.url_citation.title ?? '').slice(0, 200), url: String(a.url_citation.url) }));
      return { content: content.slice(0, maxReplyChars), latency_ms: Math.round(performance.now() - started), sources };
    },

    /**
     * @param {{ prompt: string, aspectRatio?: string, referenceImage?: string }} o referenceImage: https adresi ya da data URL
     * @returns {Promise<Buffer>}
     */
    async image({ prompt, aspectRatio, referenceImage }) {
      const content = referenceImage
        ? [{ type: 'text', text: prompt }, ...imageParts([referenceImage])]
        : prompt;
      const msg = parseReply(await openrouter({
        model: STUDIO_IMAGE_MODEL,
        messages: [{ role: 'user', content }],
        modalities: ['image', 'text'],
        ...(aspectRatio ? { image_config: { aspect_ratio: aspectRatio } } : {}),
      }));
      const url = msg.images?.[0]?.image_url.url ?? '';
      const m = /^data:image\/[a-z+.-]+;base64,(.+)$/i.exec(url);
      if (!m) throw new AppError(502, 'AI_EMPTY_REPLY', 'Görsel üretilemedi');
      return Buffer.from(m[1], 'base64');
    },

    /**
     * fal.ai kuyruğu: submit → durum sorgusu → sonuç → dosyayı indir (fal adresi saklanmaz)
     * @param {{ prompt: string, durationSec?: number, aspectRatio?: string, motion?: string, startImageUrl?: string }} o
     * @returns {Promise<Buffer>}
     */
    async video({ prompt, durationSec = 5, aspectRatio = '16:9', motion, startImageUrl }) {
      const key = extra('FAL_KEY');
      if (!key) throw unavailable('Video servisi yapılandırılmamış', 'VIDEO_NOT_CONFIGURED');
      const headers = { Authorization: `Key ${key}`, 'Content-Type': 'application/json' };
      const deadline = Date.now() + VIDEO_TIMEOUT_MS;
      /** @param {string} url @param {RequestInit} init */
      const call = async (url, init) => {
        if (new URL(url).hostname !== 'queue.fal.run') throw new AppError(502, 'AI_UPSTREAM_ERROR', 'Beklenmeyen video adresi');
        const res = await doFetch()(url, { ...init, headers, signal: AbortSignal.timeout(30_000) });
        if (!res.ok) {
          const busy = res.status === 429;
          throw new AppError(busy ? 503 : 502, busy ? 'AI_BUSY' : 'AI_UPSTREAM_ERROR', 'Video servisi hata verdi');
        }
        return /** @type {any} */ (await res.json());
      };
      const body = {
        prompt: motion ? `${prompt}. Camera/motion: ${motion}` : prompt,
        duration: String(durationSec),
        generate_audio: false, // sesli üretim iki kat ücretli
        ...(startImageUrl ? { start_image_url: startImageUrl } : { aspect_ratio: aspectRatio }),
      };
      const job = await call(`https://queue.fal.run/${startImageUrl ? FAL_VIDEO_I2V_MODEL : FAL_VIDEO_MODEL}`, { method: 'POST', body: JSON.stringify(body) });
      if (!job?.status_url || !job?.response_url) throw new AppError(502, 'AI_UPSTREAM_ERROR', 'Video işi başlatılamadı');
      for (;;) {
        const st = await call(job.status_url, { method: 'GET' });
        if (st?.status === 'COMPLETED') break;
        if (st?.status === 'FAILED' || st?.status === 'ERROR') throw new AppError(502, 'AI_UPSTREAM_ERROR', 'Video üretilemedi');
        if (Date.now() > deadline) throw new AppError(502, 'AI_UPSTREAM_ERROR', 'Video zaman aşımına uğradı');
        await sleep(deps.aiPollMs ?? 3000);
      }
      const result = await call(job.response_url, { method: 'GET' });
      const videoUrl = result?.video?.url;
      if (typeof videoUrl !== 'string') throw new AppError(502, 'AI_EMPTY_REPLY', 'Video üretilemedi');
      const download = deps.videoDownload ?? ((/** @type {string} */ u) => safeFetch(u, {
        allowHosts: ['fal.media', 'v3.fal.media', 'v3b.fal.media'], timeoutMs: 60_000, maxBytes: 200 * 1024 * 1024,
      }));
      const file = await download(videoUrl);
      if (file.status !== 200 || !file.body.length) throw new AppError(502, 'AI_UPSTREAM_ERROR', 'Video indirilemedi');
      return file.body;
    },

    /** Ses eki → metin (ses destekli model; çıktı yalnızca konuşma metni)
     * @param {Buffer} buffer @param {string} mime */
    async transcribe(buffer, mime) {
      const format = /wav/.test(mime) ? 'wav' : /mp4|m4a|aac/.test(mime) ? 'm4a' : 'mp3';
      const msg = parseReply(await openrouter({
        model: extra('TRANSCRIBE_MODEL') || TRANSCRIBE_MODEL,
        messages: [{ role: 'user', content: [
          { type: 'text', text: 'Transcribe this audio verbatim. Output only the spoken text, in its original language.' },
          { type: 'input_audio', input_audio: { data: buffer.toString('base64'), format } },
        ] }],
      }));
      const text = (msg.content ?? '').trim();
      if (!text) throw new AppError(502, 'AI_EMPTY_REPLY', 'Ses metne çevrilemedi');
      return text.slice(0, maxReplyChars);
    },

    /**
     * İçerik güvenliği sınıflandırıcısı (metin ve/veya görsel). Model yalnızca JSON döndürür.
     * @param {{ text?: string, imageUrl?: string, purpose: string }} o
     * @returns {Promise<{ allowed: boolean, category: string } | null>} anlaşılamazsa null
     */
    async moderate({ text, imageUrl, purpose }) {
      const content = [
        { type: 'text', text: `${MODERATION_RULES}\nContext: ${purpose}.\n${text ? `Text to review:\n"""${text.slice(0, 4000)}"""` : 'No text.'}` },
        ...(imageUrl ? imageParts([imageUrl]) : []),
      ];
      const msg = parseReply(await openrouter({
        model: extra('MODERATION_MODEL') || MODERATION_MODEL,
        messages: [{ role: 'user', content }],
        max_tokens: 60,
        temperature: 0,
      }));
      const m = /\{[\s\S]*\}/.exec(msg.content ?? '');
      if (!m) return null;
      try {
        const j = JSON.parse(m[0]);
        if (typeof j.allowed !== 'boolean') return null;
        return { allowed: j.allowed, category: String(j.category ?? 'none').slice(0, 40) };
      } catch {
        return null;
      }
    },
  };
}

module.exports = { createGateway, STUDIO_IMAGE_MODEL };
