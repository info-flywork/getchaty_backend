'use strict';

const { defineModule } = require('../../core/route');
const { CreateProjectsBody, CreateProjectsResponse, UpdateProjectsParams, UpdateProjectsBody, UpdateProjectsResponse, RemoveProjectsParams, RemoveProjectsResponse, CreateProjectsFilesParams, CreateProjectsFilesBody, CreateProjectsFilesResponse } = require('./schemas');

// Yollar Flutter'ın çağırdığıyla BİREBİR (sözleşme). Handler yalnızca servisi çağırır.
module.exports = defineModule('projects', '', [
  {
    method: 'post',
    path: '/projects',
    summary: 'Yeni proje (name 1–80, trim). Kullanıcı başına en fazla 200 etkin proje → 409 LIMIT_REACHE',
    auth: 'required',
    rateLimit: { windowMs: 60000, max: 20 },
    request: { body: CreateProjectsBody },
    response: CreateProjectsResponse,
    handler: ({ user, params, query, body, deps }) => deps.projects.createProjects(user, { ...params, ...query, ...body }),
  },
  {
    method: 'patch',
    path: '/projects/:id',
    summary: 'Yeniden adlandır (name 1–80). Sahiplik sorguda (user_id), değilse 404 NOT_FOUND. Cevap: Pr',
    auth: 'required',
    rateLimit: { windowMs: 60000, max: 60 },
    request: { params: UpdateProjectsParams, body: UpdateProjectsBody },
    response: UpdateProjectsResponse,
    handler: ({ user, params, query, body, deps }) => deps.projects.updateProjects(user, { ...params, ...query, ...body }),
  },
  {
    method: 'delete',
    path: '/projects/:id',
    summary: 'Yumuşak silme (deleted_at). İçindeki sohbet / medya / dosyaların project_id\'si NULL yapılı',
    auth: 'required',
    rateLimit: { windowMs: 60000, max: 60 },
    request: { params: RemoveProjectsParams },
    response: RemoveProjectsResponse,
    handler: ({ user, params, query, body, deps }) => deps.projects.removeProjects(user, { ...params, ...query, ...body }),
  },
  {
    method: 'post',
    path: '/projects/:id/files',
    summary: 'Yüklenmiş dosyayı (POST /files ya da görselse POST /media kimliği) projeye bağlar: media_i',
    auth: 'required',
    rateLimit: { windowMs: 60000, max: 60 },
    request: { params: CreateProjectsFilesParams, body: CreateProjectsFilesBody },
    response: CreateProjectsFilesResponse,
    handler: ({ user, params, query, body, deps }) => deps.projects.createProjectsFiles(user, { ...params, ...query, ...body }),
  },
]);
