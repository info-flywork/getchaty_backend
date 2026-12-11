'use strict';

const { notFound } = require('../../core/errors');
const { createLibraryRepository } = require('./repository');

const iso = (/** @type {any} */ d) => new Date(d).toISOString();

/** Arama sorgusunu kelimelere ayırır (operatör karakterleri ayıklanır); boş sorgu → '' @param {string} q */
function toBoolean(q) {
  return q.split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0, 8).join(' ');
}

/**
 * Kütüphane: projeler + son üretilen medya + geçmiş tek ekranda, arama, proje detayı. Kendi tablosu yok;
 * chats / studio / files / projects verisini toplu sorgularla birleştirir. register.js `deps.library` olarak kaydeder.
 * @param {import('../../container').Container} deps
 */
function createService(deps) {
  const repo = createLibraryRepository(deps.db);
  const baseUrl = String(deps.config.PUBLIC_BASE_URL ?? '').replace(/\/+$/, '');

  /** @param {any} row → Project (liste özeti: içerik dizileri boş) */
  const toProject = (row) => ({
    id: row.id,
    name: row.name,
    item_count: row.item_count,
    updated_at: iso(row.updated_at),
    chats: [],
    media: [],
    files: [],
    share_url: row.share_token ? `${baseUrl}/s/${row.share_token}` : null,
  });

  /** @param {any} row → FileItem */
  const toFile = (row) => ({
    id: row.id,
    name: row.name,
    kind: row.kind,
    size_bytes: row.size_bytes,
    page_count: row.page_count ?? null,
    duration_ms: row.duration_ms ?? null,
    url: deps.storage.url(row.path),
    thumb_url: row.path_thumb ? deps.storage.url(row.path_thumb) : null,
    mime_type: row.mime_type,
    media_id: row.id,
  });

  return {
    /** GET /library — 3 paralel sorgu; geçmiş bellekte birleştirilir
     * @param {any} user */
    async getLibrary(user) {
      const [projects, chats, media] = await Promise.all([
        repo.recentProjects(user.id, 20),
        deps.chats.recent(user, 30),
        deps.studio.recent(user, 30),
      ]);
      const history = [
        ...chats.map((/** @type {any} */ c) => ({
          id: `chat_${c.id}`, kind: 'chat', ref_id: c.id, title: c.title, updated_at: c.updated_at, thumb_url: null,
        })),
        ...media.map((/** @type {any} */ m) => ({
          id: `${m.kind}_${m.id}`, kind: m.kind, ref_id: m.id, title: String(m.prompt).slice(0, 60),
          updated_at: m.created_at, thumb_url: m.thumb_url ?? null,
        })),
      ].sort((a, b) => (a.updated_at < b.updated_at ? 1 : a.updated_at > b.updated_at ? -1 : 0)).slice(0, 30);
      return { projects: projects.map(toProject), recent_media: media.slice(0, 12), history };
    },

    /** GET /library/search — her bölüm ≤ 20; istenmeyen bölüm boş
     * @param {any} user @param {{ q: string, type?: string }} input */
    async getLibrarySearch(user, input) {
      const q = input.q.trim();
      const type = input.type ?? 'all';
      const want = (/** @type {string} */ k) => type === 'all' || type === k;
      const bool = toBoolean(q);
      const [projects, chats, media] = await Promise.all([
        want('projects') && bool ? repo.searchProjects(user.id, bool, 20) : [],
        want('chats') ? deps.chats.search(user, q, 20) : [],
        want('media') ? deps.studio.search(user, q, 20) : [],
      ]);
      return {
        query: q,
        total: projects.length + chats.length + media.length,
        projects: projects.map(toProject),
        chats,
        media,
      };
    },

    /** GET /projects/:id — sahiplik 404; sohbet / medya / dosya paralel
     * @param {any} user @param {{ id: string }} input */
    async getProjects(user, input) {
      const project = await deps.projects.owned(user, input.id);
      if (!project) throw notFound('Proje bulunamadı');
      const [chats, media, files] = await Promise.all([
        deps.chats.listByProject(user, project.id, 50),
        deps.studio.listByProject(user, project.id, 50),
        repo.projectFiles(user.id, project.id, 50),
      ]);
      return { ...toProject(project), chats, media, files: files.map(toFile) };
    },
  };
}

module.exports = { createService };
