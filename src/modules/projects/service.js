'use strict';

const { randomUUID, randomBytes } = require('node:crypto');
const { AppError, notFound } = require('../../core/errors');
const { createProjectsRepository } = require('./repository');

const MAX_PROJECTS = 200;

/** @param {any} row → Project (liste alanları boş; detay başka uçta) */
const toProject = (row) => ({
  id: row.id,
  name: row.name,
  item_count: row.item_count,
  updated_at: new Date(row.updated_at).toISOString(),
  chats: [],
  media: [],
  files: [],
  share_url: null,
});

/**
 * Projeler (sohbet / görsel / dosya klasörü). register.js `deps.projects` olarak kaydeder.
 * Diğer modüllerin API'si: owned, bump, setShareToken, byShareToken.
 * @param {import('../../container').Container} deps
 */
function createService(deps) {
  const repo = createProjectsRepository(deps.db);

  return {
    /** POST /projects — en çok 200 etkin proje, aşılırsa 409 LIMIT_REACHED
     * @param {any} user @param {{ name: string }} input */
    async createProjects(user, input) {
      if ((await repo.countActive(user.id)) >= MAX_PROJECTS) {
        throw new AppError(409, 'LIMIT_REACHED', `En fazla ${MAX_PROJECTS} proje oluşturabilirsin`);
      }
      return toProject(await repo.create(user.id, randomUUID(), input.name));
    },

    /** PATCH /projects/:id — yeniden adlandır; başkasınınki 404
     * @param {any} user @param {{ id: string, name: string }} input */
    async updateProjects(user, input) {
      const row = await repo.rename(user.id, input.id, input.name);
      if (!row) throw notFound('Proje bulunamadı');
      return toProject(row);
    },

    /** DELETE /projects/:id — yumuşak silme; içindekilerin project_id'si NULL (tek transaction)
     * @param {any} user @param {{ id: string }} input */
    async removeProjects(user, input) {
      const ok = await deps.db.tx(async (conn) => {
        if (!(await repo.softDelete(user.id, input.id, conn))) return false;
        await repo.detachItems(user.id, input.id, conn);
        return true;
      });
      if (!ok) throw notFound('Proje bulunamadı');
      return { id: input.id, deleted: true };
    },

    /** POST /projects/:id/files — yüklenmiş dosya / görseli projeye bağlar; zaten bağlıysa sayaç artmaz
     * @param {any} user @param {{ id: string, media_id: string }} input */
    async createProjectsFiles(user, input) {
      if (!(await repo.find(user.id, input.id))) throw notFound('Proje bulunamadı');
      let file = await deps.files.owned(user, input.media_id);
      if (!file) {
        const item = await deps.files.adoptImage(user, input.media_id); // yoksa 404 FILE_NOT_FOUND
        file = await deps.files.owned(user, item.id);
      }
      await deps.db.tx(async (conn) => {
        if (!(await repo.find(user.id, input.id, conn))) throw notFound('Proje bulunamadı');
        if (await repo.attachFile(user.id, file.id, input.id, conn)) await repo.bump(input.id, 1, conn);
      });
      return {
        id: file.id,
        name: file.name,
        kind: file.kind,
        size_bytes: file.size_bytes,
        page_count: file.page_count ?? null,
        duration_ms: file.duration_ms ?? null,
        url: deps.storage.url(file.path),
        thumb_url: file.path_thumb ? deps.storage.url(file.path_thumb) : null,
        mime_type: file.mime_type,
        media_id: file.id,
      };
    },

    /** Sahiplik: etkin proje satırı ya da null @param {any} user @param {string} id @param {any} [conn] */
    owned(user, id, conn) {
      return repo.find(user.id, String(id), conn);
    },

    /** Sayacı değiştirir (sohbet / medya ekle-çıkar; çağıranın transaction'ı) @param {string} projectId @param {number} delta @param {any} conn */
    bump(projectId, delta, conn) {
      return repo.bump(projectId, delta, conn);
    },

    /** Paylaşım belirteci (yoksa üretir: 16 bayt base64url) @param {any} user @param {string} id */
    async setShareToken(user, id) {
      if (!(await repo.find(user.id, String(id)))) throw notFound('Proje bulunamadı');
      return repo.setShare(user.id, String(id), randomBytes(16).toString('base64url'));
    },

    /** @param {string} token */
    byShareToken(token) {
      return repo.byShareToken(String(token));
    },
  };
}

module.exports = { createService };
