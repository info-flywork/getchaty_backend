'use strict';

const { defineModule } = require('../../core/route');
const { ShareChatsParams, ShareChatsBody, ShareChatsResponse, ShareProjectsParams, ShareProjectsBody, ShareProjectsResponse, GetSParams } = require('./schemas');

// Yollar Flutter'ın çağırdığıyla BİREBİR (sözleşme). Handler yalnızca servisi çağırır.
module.exports = defineModule('sharing', '', [
  {
    method: 'post',
    path: '/chats/:id/share',
    summary: 'Sohbet için paylaşım adresi üret (tekrar çağrı aynı adres)',
    auth: 'required',
    rateLimit: { windowMs: 60000, max: 20 },
    request: { params: ShareChatsParams, body: ShareChatsBody },
    response: ShareChatsResponse,
    handler: ({ user, params, deps }) => deps.sharing.shareChats(user, params),
  },
  {
    method: 'post',
    path: '/projects/:id/share',
    summary: 'Proje için paylaşım adresi üret (tekrar çağrı aynı adres)',
    auth: 'required',
    rateLimit: { windowMs: 60000, max: 20 },
    request: { params: ShareProjectsParams, body: ShareProjectsBody },
    response: ShareProjectsResponse,
    handler: ({ user, params, deps }) => deps.sharing.shareProjects(user, params),
  },
  {
    method: 'get',
    path: '/s/:token',
    summary: 'Herkese açık salt okunur paylaşım sayfası (sunucu HTML, public-short önbellek)',
    auth: 'none',
    raw: true,
    rateLimit: { windowMs: 60000, max: 60 },
    request: { params: GetSParams },
    handler: async ({ req, res, params, deps }) => {
      const page = await deps.sharing.getS(params.token, String(req.headers['accept-language'] ?? ''));
      res.status(page.status);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', page.status === 200 ? 'public, max-age=60' : 'no-store');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      // Satır içi CSS + CDN küçük resimleri; betik yok
      res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src https: data:; base-uri 'none'; form-action 'none'");
      res.send(page.html);
    },
  },
]);
