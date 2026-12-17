'use strict';

const { randomUUID } = require('node:crypto');
const { AppError, forbidden, notFound, unprocessable } = require('../../core/errors');
const { createMessagesRepository } = require('./repository');

/** Bağlama giren son mesaj sayısı */
const CONTEXT_MESSAGES = 20;
/** Görsel isteğini modele tanıtır: yanıt bu işaretle başlarsa sunucu görsel üretir */
const IMAGE_MARKER = '[[IMAGE]]';
const IMAGE_INSTRUCTION = `You can create images. When the user asks you to create, draw, generate or design an image, picture, `
  + `illustration, logo or photo, reply with exactly two lines and nothing else: line 1 = "${IMAGE_MARKER} " followed by a detailed `
  + `English image prompt; line 2 = one short sentence, in the reply language, telling the user the image is being prepared. `
  + `Never use this format for any other request.`;
const IMAGE_PROMPT_MAX = 1000;

/** Model yanıtı görsel isteği mi? @param {string} text @returns {{ prompt: string, caption: string } | null} */
function parseImageRequest(text) {
  const t = String(text ?? '').trim();
  if (!t.startsWith(IMAGE_MARKER)) return null;
  const [first, ...rest] = t.split('\n');
  const prompt = first.slice(IMAGE_MARKER.length).trim().slice(0, IMAGE_PROMPT_MAX);
  if (!prompt) return null;
  return { prompt, caption: rest.join('\n').trim() || 'Görseliniz hazırlanıyor…' };
}

/** Üretilmekte olan görselin yer tutucu eki (FileItem; url boş = hazırlanıyor) @param {string} replyId @param {string} prompt */
const pendingImage = (replyId, prompt) => ({
  id: `pending_${replyId}`, name: prompt.slice(0, 120), kind: 'image', size_bytes: 0, page_count: null, duration_ms: null,
  url: '', thumb_url: null, mime_type: 'image/webp', media_id: '', width: 0, height: 0, blurhash: null,
});
/** Belge ekinin istemde üst sınırı (karakter) */
const DOC_MAX_CHARS = 50_000;
/** Asistan bilgi dosyalarının sistem isteminde toplam üst sınırı (karakter) */
const KNOWLEDGE_MAX_CHARS = 30_000;
/** Dışa aktarma: sohbet parçası boyutu ve toplam mesaj üst sınırı */
const EXPORT_CHUNK = 200;
const EXPORT_MAX_MESSAGES = 20_000;

/** Akıllı aksiyon istemleri (sabit; kullanıcı metni ayrı mesajda gider) */
const ACTION_PROMPTS = {
  improve: 'Improve the text: fix grammar, clarity and flow while keeping its meaning and language.',
  shorten: 'Shorten the text to roughly half its length, keeping the key points and its language.',
  expand: 'Expand the text with more detail and explanation, keeping its tone and language.',
  bulletize: 'Rewrite the text as a concise bullet list (one point per line, starting with "• "), in the same language.',
};
const TONE_LABELS = { standard: 'neutral and clear', friendly: 'warm and friendly', professional: 'formal and professional', creative: 'creative and vivid' };

/** user.locale'in ilk iki harfi; geçersizse en */
const localeOf = (/** @type {any} */ user) => {
  const l = String(user?.locale || 'en').slice(0, 2).toLowerCase();
  return /^[a-z]{2}$/.test(l) ? l : 'en';
};

/** mysql2 JSON sütununu çözmüş olabilir ya da metin verebilir @param {unknown} v */
const asList = (v) => {
  const a = typeof v === 'string' ? JSON.parse(v) : v;
  return Array.isArray(a) ? a : [];
};

/** Kaynak etiketi: ilk kaynağın alan adı @param {{ url: string }[]} sources */
function sourceLabelOf(sources) {
  try {
    return sources[0] ? new URL(sources[0].url).hostname.replace(/^www\./, '').slice(0, 200) : null;
  } catch {
    return null;
  }
}

/** Başlık: kullanıcı metninin ilk 60 karakteri (tek satır) @param {string} text */
const titleOf = (text) => Array.from(String(text).replace(/\s+/g, ' ').trim()).slice(0, 60).join('') || 'Chat';

/**
 * Sohbet mesajları: yanıt üretimi (senkron), yeniden üretim, akıllı dönüştürme, beğeni, dışa aktarma.
 * Diğer modüllerin API'si: appendExchange, transcript. register.js `deps.messages` olarak kaydeder.
 * @param {import('../../container').Container} deps
 */
function createService(deps) {
  const repo = createMessagesRepository(deps.db);
  const { storage } = deps;

  /** @param {any} row → ChatMessage (mock şekli) */
  const toMessage = (row) => ({
    id: row.id,
    chat_id: row.chat_id,
    role: row.role,
    content: row.content,
    model_id: row.model_id ?? null,
    model_name: row.model_name ?? null,
    created_at: new Date(row.created_at).toISOString(),
    status: row.status,
    feedback: row.feedback,
    attachments: asList(row.attachments),
    web_search: Boolean(row.web_search),
    source_label: row.source_label ?? null,
    client_id: row.client_id ?? null,
  });

  /** @param {any} row user_files satırı → FileItem */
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

  /** Sohbet (Chat şekli) — sahip değilse / silinmişse 404 @param {any} user @param {string} id */
  const mustChat = (user, id) => deps.chats.getChats(user, id);

  /** Sohbetin modeli: etkin + kullanılabilir @param {any} user @param {{ model_id: string }} chat */
  async function chatModel(user, chat) {
    const model = await deps.models.resolve(chat.model_id);
    await deps.models.assertUsable(user, model);
    return model;
  }

  /** Dış çağrı sonrası hata → harcama iade edilir (iade hatası asıl hatayı gizlemez) */
  async function refundQuietly(user, cost, refId, quotaRef = refId) {
    await deps.wallet.refund(user, cost, { reason: 'chat_message_failed', refId, quotaRef }).catch((/** @type {any} */ e) =>
      deps.logger.warn('chat_refund_failed', { err: String(e) }));
  }

  /**
   * Ek dosyaları çözer: sahiplik (404), FileItem'lar, görsel / belge / ses girdileri.
   * @param {any} user @param {{ media_id: string }[]} refs @param {{ capabilities?: unknown }} model
   */
  async function resolveAttachments(user, refs, model) {
    /** @type {any[]} */
    const items = [];
    /** @type {string[]} */
    const images = [];
    /** @type {{ name: string, text: string }[]} */
    const docs = [];
    /** @type {string[]} */
    const speech = [];
    const ids = [...new Set(refs.map((r) => r.media_id))];
    for (const id of ids) {
      const owned = await deps.files.owned(user, id);
      const item = owned ? fileItem(owned) : await deps.files.adoptImage(user, id);
      const res = await deps.files.resolveAttachment(user, id);
      items.push(item);
      if (res.type === 'image') images.push(res.url);
      else if (res.type === 'document') docs.push({ name: item.name, text: String(res.text ?? '').slice(0, DOC_MAX_CHARS) });
      else if (res.buffer) speech.push(await deps.models.transcribe(res.buffer, item.mime_type));
    }
    const caps = asList(model.capabilities);
    if (images.length && !caps.includes('vision')) throw new AppError(422, 'MODEL_NO_VISION', 'Bu model görselleri okuyamıyor');
    return { items, images, docs, speech };
  }

  /** Sistem istemi: asistan talimatı + bilgi dosyaları, sohbet ayarları, tools, kullanıcının dili
   * @param {any} user @param {any} chat @param {Record<string, unknown>} tools */
  async function buildSystem(user, chat, tools) {
    const parts = [];
    if (chat.assistant_id) {
      const ctx = await repo.assistantContext(user.id, chat.assistant_id);
      if (ctx?.instructions.trim()) parts.push(ctx.instructions.trim());
      let room = KNOWLEDGE_MAX_CHARS;
      for (const f of ctx?.files ?? []) {
        if (room <= 0) break;
        const text = String(await deps.files.text(user, f.id)).slice(0, room);
        if (!text) continue;
        room -= text.length;
        parts.push(`--- ${f.name} ---\n${text}`);
      }
    }
    const s = chat.settings;
    if (s && /^[a-z_-]{1,20}$/.test(String(s.response_length))) parts.push(`Preferred response length: ${s.response_length}.`);
    if (s && /^[a-z_-]{1,20}$/.test(String(s.tone))) parts.push(`Preferred tone: ${s.tone}.`);
    const lang = typeof tools.response_language === 'string' && /^[A-Za-z]{2,3}([-_][A-Za-z0-9]{2,8})*$/.test(tools.response_language)
      ? tools.response_language : localeOf(user);
    parts.push(`Reply in the language "${lang}" unless the user clearly writes in another language.`);
    if (chat.kind === 'voice') {
      // Sesli sohbet: cevap yüksek sesle okunur — kısa, doğal konuşma dili.
      parts.push('This is a spoken voice conversation; your reply will be read aloud. Answer in 1-3 short, natural sentences like a person talking. No lists, headings, markdown, emojis, links or code. If more detail is needed, give the key point and offer to continue.');
    } else {
      parts.push(IMAGE_INSTRUCTION);
    }
    if (tools.memory === true) parts.push('Use relevant details from earlier in this conversation to personalise the answer.');
    return parts.join('\n\n');
  }

  /** Dış çağrı: yanıt metni + kaynak. webSearch → OpenRouter web eklentisi
   * @param {any} model @param {{ role: string, content: string }[]} messages @param {string} [system] @param {{ webSearch?: boolean, images?: string[] }} [o] */
  async function generate(model, messages, system, o = {}) {
    const reply = await deps.models.chat({ model, messages, system: system || undefined, webSearch: o.webSearch, images: o.images });
    return { content: reply.content, sourceLabel: o.webSearch ? sourceLabelOf(reply.sources) : null };
  }

  /**
   * Kullanıcı + yanıt mesajını yazar, sohbeti günceller (+2, önizleme, ilk mesajsa başlık). conn yoksa kendi transaction'ı.
   * @param {any} user @param {{ id: string, message_count?: number }} chat
   * @param {{ userContent: string, attachments?: unknown[], reply: { id?: string, content: string, modelId: string | null, modelName: string | null, webSearch?: boolean, sourceLabel?: string | null }, tokenCost?: number }} o
   * @param {any} [conn]
   */
  async function appendExchange(user, chat, { userContent, attachments = [], reply, tokenCost = 0 }, conn) {
    if (!conn) return deps.db.tx((c) => appendExchange(user, chat, { userContent, attachments, reply, tokenCost }, c));
    const now = Date.now();
    const replyId = reply.id ?? randomUUID();
    await repo.setTitleIfFirst(user.id, chat.id, titleOf(userContent), conn);
    await repo.insertMany([
      { id: randomUUID(), chatId: chat.id, userId: user.id, role: 'user', content: userContent, attachments, createdAt: new Date(now) },
      { id: replyId, chatId: chat.id, userId: user.id, role: 'assistant', content: reply.content, modelId: reply.modelId,
        modelName: reply.modelName, webSearch: reply.webSearch, sourceLabel: reply.sourceLabel, attachments: reply.attachments ?? [],
        tokenCost, createdAt: new Date(now + 1) },
    ], conn);
    await deps.chats.touch(chat.id, reply.content, 2, conn);
    return toMessage(await repo.find(user.id, chat.id, replyId, conn));
  }

  /** Mesaj (sohbet + kullanıcı eşleşmeli, değilse 404) @param {any} user @param {string} chatId @param {string} id */
  async function mustMessage(user, chatId, id) {
    const m = await repo.find(user.id, chatId, id);
    if (!m) throw notFound('Mesaj bulunamadı');
    return m;
  }

  return {
    appendExchange,

    /** GET /chats/:id/messages — imleçli sayfa (artan sıra) + chat nesnesi; sahiplik chat üzerinden
     * @param {any} user @param {{ id: string, cursor?: string, limit: number }} input */
    async listChatsMessages(user, input) {
      const chat = await mustChat(user, input.id);
      const { rows, nextCursor } = await repo.list(chat.id, { cursor: input.cursor, limit: input.limit });
      return { items: rows.map(toMessage), next_cursor: nextCursor, chat };
    },

    /** POST /chats/:id/messages — SENKRON yanıt üretimi; dış çağrı hata verirse hiçbir şey yazılmaz, harcama iade edilir
     * @param {any} user @param {{ id: string, content: string, attachments: { media_id: string }[], web_search: boolean, tools: Record<string, unknown> }} input */
    async createChatsMessages(user, input) {
      const chat = await mustChat(user, input.id);
      if (chat.kind === 'voice' && !(await deps.entitlements.isActive(user.id))) {
        throw forbidden('Sesli sohbet Pro üyelere açık', 'PREMIUM_REQUIRED');
      }
      const model = await chatModel(user, chat);
      const webSearch = input.web_search || input.tools.web_search === true;
      const att = await resolveAttachments(user, input.attachments, model);
      const system = await buildSystem(user, chat, input.tools);
      const history = await repo.recent(chat.id, CONTEXT_MESSAGES);
      // modele giden son mesaj: metin + belge metinleri + ses çözümü (saklanan içerik yalnızca kullanıcının yazdığı)
      const extra = [...att.docs.map((d) => `--- ${d.name} ---\n${d.text}`), ...att.speech.map((s) => `[Audio transcript]\n${s}`)];
      const prompt = [input.content, ...extra].filter(Boolean).join('\n\n');

      const replyId = randomUUID();
      // ücretsizde: mesaj hakkı + eklenen her fotoğraf için fotoğraf hakkı (sesli mesaj da bir mesaj sayılır)
      const cost = await deps.wallet.chargeText(user, model, { reason: 'chat_message', refId: replyId, photos: att.images.length });
      try {
        const out = await generate(model, [...history, { role: 'user', content: prompt }], system, { webSearch, images: att.images });
        const image = parseImageRequest(out.content);
        if (image) {
          // görsel isteği: önce bekleyen ekli yanıt yazılır (iş bitince worker eki doldurur), sonra iş başlar
          const pending = await appendExchange(user, chat, {
            userContent: input.content, attachments: att.items, tokenCost: cost,
            reply: { id: replyId, content: image.caption, modelId: model.id, modelName: model.name, webSearch: false,
              sourceLabel: null, attachments: [pendingImage(replyId, image.prompt)] },
          });
          try {
            await deps.studio.startChatImage(user, { prompt: image.prompt, chatMessageId: replyId });
            return pending;
          } catch (err) {
            // hak bitti / servis yok: yanıt metni sebebi söyler, ek kalkar (mesaj hakkı yanıt verildiği için harcanmış sayılır)
            const reason = err instanceof AppError ? err.message : 'Görsel üretilemedi, lütfen tekrar deneyin.';
            await repo.setImageFailed(user.id, replyId, reason);
            return toMessage(await repo.find(user.id, chat.id, replyId));
          }
        }
        return await appendExchange(user, chat, {
          userContent: input.content, attachments: att.items, tokenCost: cost,
          reply: { id: replyId, content: out.content, modelId: model.id, modelName: model.name, webSearch, sourceLabel: out.sourceLabel },
        });
      } catch (err) {
        await refundQuietly(user, cost, replyId);
        throw err;
      }
    },

    /** POST /chats/:id/messages/:messageId/regenerate — eski yanıtın YERİNE (aynı id, created_at korunur)
     * @param {any} user @param {{ id: string, messageId: string }} input */
    async createChatsMessagesRegenerate(user, input) {
      const chat = await mustChat(user, input.id);
      const msg = await mustMessage(user, chat.id, input.messageId);
      if (msg.role !== 'assistant') throw notFound('Mesaj bulunamadı');
      const model = await chatModel(user, chat);
      const history = await repo.before(chat.id, msg.created_at, msg.id, CONTEXT_MESSAGES);
      while (history.length && history[history.length - 1].role === 'assistant') history.pop();
      if (!history.length) throw unprocessable('Yeniden üretilecek bağlam yok');
      const system = await buildSystem(user, chat, {});
      const webSearch = Boolean(msg.web_search);

      const quotaRef = randomUUID(); // aynı mesaj birden çok kez üretilebilir: hak kaydı her denemede ayrı
      const cost = await deps.wallet.chargeText(user, model, { reason: 'chat_regenerate', refId: msg.id, quotaRef });
      try {
        const out = await generate(model, history, system, { webSearch });
        const later = await repo.hasAfter(chat.id, msg.created_at, msg.id);
        await deps.db.tx(async (conn) => {
          await repo.replace(user.id, msg.id, {
            content: out.content, modelId: model.id, modelName: model.name, webSearch, sourceLabel: out.sourceLabel, tokenCost: cost,
          }, conn);
          await deps.chats.touch(chat.id, later ? chat.last_message_preview : out.content, 0, conn);
        });
      } catch (err) {
        await refundQuietly(user, cost, msg.id, quotaRef);
        throw err;
      }
      return toMessage(await repo.find(user.id, chat.id, msg.id));
    },

    /** POST /chats/:id/messages/:messageId/transform — kaynak metin sabit istemle dönüştürülür, YENİ assistant mesajı eklenir
     * @param {any} user @param {{ id: string, messageId: string, action: string, language?: string, tone?: string }} input */
    async createChatsMessagesTransform(user, input) {
      const action = input.action === 'changeTone' ? 'change_tone' : input.action;
      if (action === 'translate' && !input.language) throw unprocessable('Çeviri için language gerekli', [{ field: 'language', message: 'Zorunlu' }]);
      if (action === 'change_tone' && !input.tone) throw unprocessable('Ton değişimi için tone gerekli', [{ field: 'tone', message: 'Zorunlu' }]);
      const chat = await mustChat(user, input.id);
      const src = await mustMessage(user, chat.id, input.messageId);
      const model = await chatModel(user, chat);
      const instruction = action === 'translate' ? `Translate the text into "${input.language}". Keep the formatting.`
        : action === 'change_tone' ? `Rewrite the text in a ${TONE_LABELS[/** @type {keyof typeof TONE_LABELS} */ (input.tone)]} tone, keeping its meaning and language.`
          : ACTION_PROMPTS[/** @type {keyof typeof ACTION_PROMPTS} */ (action)];
      const system = `${instruction} Output only the resulting text, without explanations.`;

      const id = randomUUID();
      const cost = await deps.wallet.chargeText(user, model, { reason: 'chat_transform', refId: id });
      try {
        const out = await generate(model, [{ role: 'user', content: String(src.content).slice(0, DOC_MAX_CHARS) }], system);
        await deps.db.tx(async (conn) => {
          await repo.insertMany([{ id, chatId: chat.id, userId: user.id, role: 'assistant', content: out.content, modelId: model.id,
            modelName: model.name, replyToId: src.id, tokenCost: cost, createdAt: new Date() }], conn);
          await deps.chats.touch(chat.id, out.content, 1, conn);
        });
      } catch (err) {
        await refundQuietly(user, cost, id);
        throw err;
      }
      return toMessage(await repo.find(user.id, chat.id, id));
    },

    /** PATCH /chats/:id/messages/:messageId/feedback — yalnızca assistant mesajı; cevap null
     * @param {any} user @param {{ id: string, messageId: string, feedback: string }} input */
    async updateChatsMessagesFeedback(user, input) {
      const msg = await mustMessage(user, (await mustChat(user, input.id)).id, input.messageId);
      if (msg.role !== 'assistant') throw new AppError(422, 'NOT_ASSISTANT_MESSAGE', 'Yalnızca yanıtlara geri bildirim verilebilir');
      await repo.setFeedback(user.id, msg.id, input.feedback);
      return null;
    },

    /** POST /chats/export — sohbetler 200'lük parçalarla (imleç) okunur, JSON birikerek yazılır, dosya olarak saklanır
     * @param {any} user */
    async createChatsExport(user) {
      /** @type {string[]} */
      const out = ['{"exported_at":', JSON.stringify(new Date().toISOString()), ',"chats":['];
      let total = 0;
      let first = true;
      /** @type {{ ts: Date, id: string } | null} */
      let after = null;
      for (;;) {
        const chats = await repo.exportChats(user.id, after, EXPORT_CHUNK);
        if (!chats.length) break;
        const msgs = await repo.exportMessages(chats.map((c) => c.id), EXPORT_MAX_MESSAGES - total + 1);
        total += msgs.length;
        if (total > EXPORT_MAX_MESSAGES) throw new AppError(413, 'EXPORT_TOO_LARGE', 'Sohbet geçmişin tek seferde dışa aktarılamayacak kadar büyük');
        /** @type {Map<string, any[]>} */
        const byChat = new Map();
        for (const m of msgs) byChat.set(m.chat_id, [...(byChat.get(m.chat_id) ?? []), m]);
        for (const c of chats) {
          out.push(first ? '' : ',', JSON.stringify({
            id: c.id, title: c.title, kind: c.kind, model_id: c.model_id,
            created_at: new Date(c.created_at).toISOString(), updated_at: new Date(c.updated_at).toISOString(),
            messages: (byChat.get(c.id) ?? []).map((m) => ({
              role: m.role, content: m.content, model_name: m.model_name, feedback: m.feedback, created_at: new Date(m.created_at).toISOString(),
            })),
          }));
          first = false;
        }
        const last = chats[chats.length - 1];
        after = { ts: new Date(last.updated_at), id: last.id };
        if (chats.length < EXPORT_CHUNK) break;
      }
      out.push(']}');
      const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      return deps.files.storeGenerated(user, {
        name: `getchaty-chats-${day}.json`, mime: 'application/json', buffer: Buffer.from(out.join(''), 'utf8'), source: 'export',
      });
    },

    /** Paylaşım sayfası: sohbetin son mesajları (artan) — sahip kullanıcıyla çağrılır
     * @param {{ id: string }} user @param {string} chatId @param {number} limit */
    async transcript(user, chatId, limit) {
      return (await repo.transcript(user.id, String(chatId), limit)).map((m) => ({
        id: m.id, role: m.role, content: m.content, created_at: new Date(m.created_at).toISOString(),
      }));
    },
  };
}

module.exports = { createService, parseImageRequest };
