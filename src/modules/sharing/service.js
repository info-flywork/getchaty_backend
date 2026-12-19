'use strict';

const { createSharingRepository } = require('./repository');
const { langOf, notFoundPage, chatPage, projectPage } = require('./page');

const MAX_MESSAGES = 100;
const MAX_CHATS = 50;
const MAX_THUMBS = 30;

/** Herkese açık sayfaya "Rapor et" bağlantısı (moderation modülünün rapor sayfası) @param {string} html @param {string} token @param {string} lang */
const withReport = (html, token, lang) => html.replace('</main>',
  `<p style="text-align:center;margin-top:24px"><a href="/s/${token}/report" rel="nofollow" style="color:#b3261e">${lang === 'tr' ? 'Bu içeriği rapor et' : 'Report this content'}</a></p></main>`);

/**
 * Paylaşım bağlantıları: sohbet / proje için salt okunur herkese açık sayfa. register.js `deps.sharing` olarak kaydeder.
 * Belirteç sohbet / proje modüllerinde durur (setShareToken / byShareToken); burada adres ve sayfa üretilir.
 * @param {import('../../container').Container} deps
 */
function createService(deps) {
  const repo = createSharingRepository(deps.db);
  const baseUrl = String(deps.config.PUBLIC_BASE_URL ?? '').replace(/\/+$/, '');

  return {
    /** POST /chats/:id/share — sahiplik (yoksa / başkasınınsa 404) → belirteç yoksa üretir; tekrar çağrı aynı adres
     * @param {any} user @param {{ id: string }} input */
    async shareChats(user, input) {
      return { share_url: `${baseUrl}/s/${await deps.chats.setShareToken(user, input.id)}` };
    },

    /** POST /projects/:id/share — aynı kural
     * @param {any} user @param {{ id: string }} input */
    async shareProjects(user, input) {
      return { share_url: `${baseUrl}/s/${await deps.projects.setShareToken(user, input.id)}` };
    },

    /** GET /s/:token — sayfa HTML'i; bulunamazsa 404 HTML. Sahibin adı / e-postası sayfaya girmez.
     * @param {string} token @param {string} acceptLanguage @returns {Promise<{ status: number, html: string }>} */
    async getS(token, acceptLanguage) {
      const lang = langOf(acceptLanguage);
      const missing = { status: 404, html: notFoundPage(lang) };
      if (!/^[A-Za-z0-9_-]{22}$/.test(token)) return missing;

      const chat = await deps.chats.byShareToken(token);
      if (chat) {
        const messages = await deps.messages.transcript({ id: chat.user_id }, chat.id, MAX_MESSAGES);
        return { status: 200, html: withReport(chatPage(chat, messages, lang), token, lang) };
      }
      const project = await deps.projects.byShareToken(token);
      if (!project) return missing;
      const owner = { id: project.user_id };
      const [chats, thumbs] = await Promise.all([
        deps.chats.listByProject(owner, project.id, MAX_CHATS),
        repo.thumbs(project.user_id, project.id, MAX_THUMBS),
      ]);
      const urls = thumbs.map((r) => deps.storage.url(r.path_thumb));
      return { status: 200, html: withReport(projectPage(project, chats, urls, lang), token, lang) };
    },
  };
}

module.exports = { createService };
