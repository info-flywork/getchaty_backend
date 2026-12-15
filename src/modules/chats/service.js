'use strict';

const { randomBytes } = require('node:crypto');
const { forbidden, notFound, unprocessable } = require('../../core/errors');
const { createChatsRepository } = require('./repository');

/** Yeni sohbetin başlangıç başlığı (kullanıcının dilinde); ilk mesajla mesaj modülü başlığı günceller */
const NEW_CHAT_TITLES = {
  tr: 'Yeni sohbet', en: 'New chat', de: 'Neuer Chat', fr: 'Nouvelle discussion', es: 'Nuevo chat', it: 'Nuova chat',
  pt: 'Novo chat', ja: '新しいチャット', ko: '새 채팅', zh: '新对话', ru: 'Новый чат', hi: 'नई चैट',
};

/** user.locale'in ilk iki harfi (zh-CN → zh); geçersizse en */
const localeOf = (/** @type {any} */ user) => {
  const l = String(user?.locale || 'en').slice(0, 2).toLowerCase();
  return /^[a-z]{2}$/.test(l) ? l : 'en';
};

/** mysql2 JSON sütununu çözmüş olabilir ya da metin verebilir @param {unknown} v */
const parseSettings = (v) => {
  if (!v) return null;
  const o = typeof v === 'string' ? JSON.parse(v) : v;
  return o && typeof o === 'object' ? o : null;
};

/**
 * Sohbetler: liste, oluştur, detay, yeniden adlandır / model değiştir, ayarlar, kaydet, sil. register.js `deps.chats` olarak kaydeder.
 * Diğer modüllerin API'si: owned, createForTool, touch, setShareToken, byShareToken, listByProject, search, recent.
 * @param {import('../../container').Container} deps
 */
function createService(deps) {
  const repo = createChatsRepository(deps.db);
  const baseUrl = String(deps.config.PUBLIC_BASE_URL ?? '').replace(/\/+$/, '');

  /** @param {any} row → Chat (mock şekli) */
  const toChat = (row) => ({
    id: row.id,
    title: row.title,
    kind: row.kind,
    model_id: row.model_id,
    model_name: row.model_name,
    assistant_id: row.assistant_id ?? null,
    assistant_name: row.assistant_name ?? null,
    project_id: row.project_id ?? null,
    source_url: row.source_url ?? null,
    last_message_preview: row.last_message_preview ?? '',
    updated_at: new Date(row.updated_at).toISOString(),
    is_saved: Boolean(row.is_saved),
    message_count: row.message_count,
    settings: parseSettings(row.settings),
    share_url: row.share_token ? `${baseUrl}/s/${row.share_token}` : null,
  });

  /** @param {any} user @param {string} id */
  async function mustFind(user, id) {
    const row = await repo.find(user.id, localeOf(user), id);
    if (!row) throw notFound('Sohbet bulunamadı');
    return row;
  }

  /** Model etkin + kullanılabilir mi (422 MODEL_UNAVAILABLE / 403 PREMIUM_REQUIRED) @param {any} user @param {string} modelId */
  async function checkModel(user, modelId) {
    const model = await deps.models.resolve(modelId);
    await deps.models.assertUsable(user, model);
  }

  return {
    /** GET /chats — imleçli liste, tek sorgu (JOIN)
     * @param {any} user @param {{ cursor?: string, limit: number }} page */
    async listChats(user, page) {
      const { rows, nextCursor } = await repo.list(user.id, localeOf(user), page);
      return { items: rows.map(toChat), next_cursor: nextCursor };
    },

    /** POST /chats — boş sohbet; sohbet + proje sayacı + profil sayacı tek transaction
     * @param {any} user @param {{ model_id: string, assistant_id?: string, project_id?: string, kind?: string }} input */
    async createChats(user, input) {
      await checkModel(user, input.model_id);
      const kind = input.kind ?? (input.assistant_id ? 'assistant' : 'standard');
      if (kind === 'assistant' && !input.assistant_id) throw unprocessable('Asistan sohbeti için assistant_id gerekli');
      if (kind === 'voice' && !(await deps.entitlements.isActive(user.id))) throw forbidden('Sesli sohbet Pro üyelere açık', 'PREMIUM_REQUIRED');
      if (input.assistant_id && !(await repo.assistantUsable(user.id, input.assistant_id))) throw notFound('Asistan bulunamadı');
      const id = await deps.db.tx(async (conn) => {
        if (input.project_id) {
          if (!(await deps.projects.owned(user, input.project_id, conn))) throw notFound('Proje bulunamadı');
          await deps.projects.bump(input.project_id, 1, conn);
        }
        const chatId = await repo.insert({
          userId: user.id, title: NEW_CHAT_TITLES[/** @type {keyof typeof NEW_CHAT_TITLES} */ (localeOf(user))] ?? NEW_CHAT_TITLES.en,
          kind, modelId: input.model_id, assistantId: input.assistant_id, projectId: input.project_id,
        }, conn);
        await deps.profile.bump(user.id, 'chat_count', 1, conn);
        return chatId;
      });
      return toChat(await mustFind(user, id));
    },

    /** GET /chats/:id @param {any} user @param {string} id */
    async getChats(user, id) {
      return toChat(await mustFind(user, id));
    },

    /** PATCH /chats/:id — başlık ve / veya model; en az biri
     * @param {any} user @param {string} id @param {{ title?: string, model_id?: string }} input */
    async updateChats(user, id, input) {
      if (input.title === undefined && input.model_id === undefined) throw unprocessable('title ya da model_id gerekli');
      if (!(await repo.owned(user.id, id))) throw notFound('Sohbet bulunamadı');
      if (input.model_id !== undefined) await checkModel(user, input.model_id);
      await repo.update(user.id, id, { title: input.title, modelId: input.model_id });
      return null;
    },

    /** DELETE /chats/:id — yumuşak silme + sayaçlar tek transaction; paylaşım kapanır
     * @param {any} user @param {string} id */
    async removeChats(user, id) {
      const row = await repo.owned(user.id, id);
      if (!row) throw notFound('Sohbet bulunamadı');
      const ok = await deps.db.tx(async (conn) => {
        if (!(await repo.softDelete(user.id, id, conn))) return false;
        if (row.project_id) await deps.projects.bump(row.project_id, -1, conn);
        await deps.profile.bump(user.id, 'chat_count', -1, conn);
        return true;
      });
      if (!ok) throw notFound('Sohbet bulunamadı');
      return null;
    },

    /** DELETE /chats — geçmişi temizle; yalnızca etkilenen projelerin sayacı düşer
     * @param {any} user */
    async removeAllChats(user) {
      await deps.db.tx(async (conn) => {
        const perProject = await repo.projectCounts(user.id, conn);
        const deleted = await repo.softDeleteAll(user.id, conn);
        for (const p of perProject) await deps.projects.bump(p.project_id, -Number(p.n), conn);
        if (deleted) await deps.profile.bump(user.id, 'chat_count', -deleted, conn);
      });
      return null;
    },

    /** PATCH /chats/:id/settings — üçü birlikte settings JSON'una yazılır
     * @param {any} user @param {string} id @param {{ response_length: string, tone: string, font_size: string }} input */
    async updateChatsSettings(user, id, input) {
      if (!(await repo.owned(user.id, id))) throw notFound('Sohbet bulunamadı');
      await repo.setSettings(user.id, id, { response_length: input.response_length, tone: input.tone, font_size: input.font_size });
      return null;
    },

    /** POST /chats/:id/save — kütüphaneye kaydet (idempotent)
     * @param {any} user @param {string} id */
    async saveChats(user, id) {
      if (!(await repo.owned(user.id, id))) throw notFound('Sohbet bulunamadı');
      await repo.markSaved(user.id, id);
      return null;
    },

    /** Sahiplik: sohbet satırı (id, user_id, project_id, share_token) ya da null
     * @param {any} user @param {string} id @param {any} [conn] */
    owned(user, id, conn) {
      return repo.owned(user.id, String(id), conn);
    },

    /** Stüdyo / web sohbeti (araç) için sohbet açar; çağıranın transaction'ında
     * @param {any} user @param {{ kind: string, title: string, modelId: string, sourceUrl?: string | null }} input @param {any} conn */
    async createForTool(user, input, conn) {
      const id = await repo.insert({
        userId: user.id, title: String(input.title).slice(0, 120), kind: input.kind, modelId: input.modelId,
        sourceUrl: input.sourceUrl ?? null,
      }, conn);
      await deps.profile.bump(user.id, 'chat_count', 1, conn);
      return toChat(/** @type {any} */ (await repo.find(user.id, localeOf(user), id, conn)));
    },

    /** Son mesaj bilgisi: updated_at, önizleme (ilk 200), mesaj sayısı
     * @param {string} chatId @param {string} preview @param {number} deltaMessages @param {any} [conn] */
    touch(chatId, preview, deltaMessages, conn) {
      return repo.touch(chatId, preview, deltaMessages, conn);
    },

    /** Paylaşım belirteci (yoksa üretir: 16 bayt base64url = 22 karakter); sahip değilse 404
     * @param {any} user @param {string} id */
    async setShareToken(user, id) {
      if (!(await repo.owned(user.id, String(id)))) throw notFound('Sohbet bulunamadı');
      return repo.setShare(String(id), randomBytes(16).toString('base64url'));
    },

    /** @param {string} token */
    byShareToken(token) {
      return repo.byShareToken(String(token));
    },

    /** Projedeki sohbetler (Chat şekli) @param {any} user @param {string} projectId @param {number} limit */
    async listByProject(user, projectId, limit) {
      return (await repo.listByProject(user.id, localeOf(user), projectId, limit)).map(toChat);
    },

    /** Başlık / son mesaj araması (Chat şekli) @param {any} user @param {string} q @param {number} limit */
    async search(user, q, limit) {
      const text = String(q ?? '').trim();
      if (!text) return [];
      return (await repo.search(user.id, localeOf(user), text, limit)).map(toChat);
    },

    /** Son sohbetler (Chat şekli) @param {any} user @param {number} limit */
    async recent(user, limit) {
      return (await repo.recent(user.id, localeOf(user), limit)).map(toChat);
    },
  };
}

module.exports = { createService, NEW_CHAT_TITLES };
