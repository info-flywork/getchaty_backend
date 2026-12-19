'use strict';

const { defineModule } = require('../../core/route');
const { CreateReportBody, CreateReportResponse, ShareReportParams, ShareReportQuery } = require('./schemas');
const { reportPage } = require('./page');

module.exports = defineModule('moderation', '', [
  {
    method: 'post',
    path: '/reports',
    summary: 'Uygunsuz içerik raporu (üretilen medya, sohbet mesajı, paylaşım bağlantısı)',
    auth: 'optional',
    rateLimit: { windowMs: 60000, max: 20 },
    request: { body: CreateReportBody },
    response: CreateReportResponse,
    handler: ({ user, body, deps }) => deps.moderation.createReport(user ?? null, body),
  },
  {
    method: 'get',
    path: '/s/:token/report',
    summary: 'Paylaşım sayfasından rapor: sebep seçimi, seçilince kayıt + bağlantı kapatılır, onay sayfası',
    auth: 'none',
    raw: true,
    rateLimit: { windowMs: 60000, max: 20 },
    request: { params: ShareReportParams, query: ShareReportQuery },
    handler: async ({ req, res, params, query, deps }) => {
      const lang = /^\s*tr/i.test(String(req.headers['accept-language'] ?? '')) ? 'tr' : 'en';
      const valid = /^[A-Za-z0-9_-]{22}$/.test(params.token);
      if (valid && query.reason) await deps.moderation.createReport(null, { target_type: 'share', target_id: params.token, reason: query.reason });
      res.status(valid ? 200 : 404);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'");
      res.send(reportPage(params.token, valid ? (query.reason ? 'done' : 'choose') : 'invalid', lang));
    },
  },
]);
