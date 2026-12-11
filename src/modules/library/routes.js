'use strict';

const { defineModule } = require('../../core/route');
const { GetLibraryResponse, GetLibrarySearchQuery, GetLibrarySearchResponse, GetProjectsParams, GetProjectsResponse } = require('./schemas');

// Yollar Flutter'ın çağırdığıyla BİREBİR (sözleşme). Handler yalnızca servisi çağırır.
module.exports = defineModule('library', '', [
  {
    method: 'get',
    path: '/library',
    summary: 'Kütüphane: projeler, son medya, geçmiş',
    auth: 'required',
    response: GetLibraryResponse,
    handler: ({ user, deps }) => deps.library.getLibrary(user),
  },
  {
    method: 'get',
    path: '/library/search',
    summary: 'Kütüphanede ara (proje / sohbet / medya)',
    auth: 'required',
    rateLimit: { windowMs: 60000, max: 60 },
    request: { query: GetLibrarySearchQuery },
    response: GetLibrarySearchResponse,
    handler: ({ user, query, deps }) => deps.library.getLibrarySearch(user, query),
  },
  {
    method: 'get',
    path: '/projects/:id',
    summary: 'Proje detayı: sohbetler, medya, dosyalar',
    auth: 'required',
    request: { params: GetProjectsParams },
    response: GetProjectsResponse,
    handler: ({ user, params, deps }) => deps.library.getProjects(user, params),
  },
]);
