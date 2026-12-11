'use strict';

const { defineModule } = require('../../core/route');
const { CreateStudioFileAnalysesBody, CreateStudioFileAnalysesResponse, CreateStudioFileTranslationsBody, CreateStudioFileTranslationsResponse, GetStudioYoutubePreviewQuery, GetStudioYoutubePreviewResponse, CreateStudioYoutubeSummariesBody, CreateStudioYoutubeSummariesResponse, CreateStudioWebPagesBody, CreateStudioWebPagesResponse, CreateStudioWebPagesAskParams, CreateStudioWebPagesAskBody, CreateStudioWebPagesAskResponse } = require('./schemas');

// Yollar Flutter'ın çağırdığıyla BİREBİR (sözleşme). Handler yalnızca servisi çağırır.
module.exports = defineModule('studio_docs', '', [
  {
    method: 'post',
    path: '/studio/file-analyses',
    status: 202,
    summary: 'Dosyayı soruyla analiz et (iş kuyruğu; sonuç yeni sohbet)',
    auth: 'required',
    rateLimit: { windowMs: 60000, max: 6 },
    request: { body: CreateStudioFileAnalysesBody },
    response: CreateStudioFileAnalysesResponse,
    handler: ({ user, body, deps }) => deps.studioDocs.createStudioFileAnalyses(user, body),
  },
  {
    method: 'post',
    path: '/studio/file-translations',
    status: 202,
    summary: 'Belgeyi çevir (iş kuyruğu; sonuç yeni sohbet + çeviri dosyası)',
    auth: 'required',
    rateLimit: { windowMs: 60000, max: 6 },
    request: { body: CreateStudioFileTranslationsBody },
    response: CreateStudioFileTranslationsResponse,
    handler: ({ user, body, deps }) => deps.studioDocs.createStudioFileTranslations(user, body),
  },
  {
    method: 'get',
    path: '/studio/youtube/preview',
    summary: 'YouTube bağlantısı önizlemesi (başlık, kanal, süre, kapak)',
    auth: 'required',
    rateLimit: { windowMs: 60000, max: 20 },
    request: { query: GetStudioYoutubePreviewQuery },
    response: GetStudioYoutubePreviewResponse,
    handler: ({ query, deps }) => deps.studioDocs.getStudioYoutubePreview(query),
  },
  {
    method: 'post',
    path: '/studio/youtube-summaries',
    status: 202,
    summary: 'YouTube videosunu özetle (iş kuyruğu; sonuç yeni sohbet)',
    auth: 'required',
    rateLimit: { windowMs: 60000, max: 6 },
    request: { body: CreateStudioYoutubeSummariesBody },
    response: CreateStudioYoutubeSummariesResponse,
    handler: ({ user, body, deps }) => deps.studioDocs.createStudioYoutubeSummaries(user, body),
  },
  {
    method: 'post',
    path: '/studio/web-pages',
    status: 201,
    summary: 'Web sayfasını oku ve sohbet aç (ücretsiz)',
    auth: 'required',
    rateLimit: { windowMs: 60000, max: 10 },
    request: { body: CreateStudioWebPagesBody },
    response: CreateStudioWebPagesResponse,
    handler: ({ user, body, deps }) => deps.studioDocs.createStudioWebPages(user, body),
  },
  {
    method: 'post',
    path: '/studio/web-pages/:id/ask',
    status: 201,
    summary: 'Okunan web sayfasına soru sor (yanıt sohbete yazılır)',
    auth: 'required',
    rateLimit: { windowMs: 60000, max: 20 },
    request: { params: CreateStudioWebPagesAskParams, body: CreateStudioWebPagesAskBody },
    response: CreateStudioWebPagesAskResponse,
    handler: ({ user, params, body, deps }) => deps.studioDocs.createStudioWebPagesAsk(user, { ...params, ...body }),
  },
]);
