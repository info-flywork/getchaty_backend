'use strict';

const { defineModule } = require('../../core/route');
const { ListAssistantsResponse, ListAssistantsCoversResponse, CreateAssistantsCoversGenerateBody, CreateAssistantsCoversGenerateResponse, CreateAssistantsTestBody, CreateAssistantsTestResponse, CreateAssistantsBody, CreateAssistantsResponse } = require('./schemas');

// Yollar Flutter'ın çağırdığıyla BİREBİR (sözleşme). Handler yalnızca servisi çağırır.
module.exports = defineModule('assistants', '', [
  {
    method: 'get',
    path: '/assistants',
    summary: 'Kendi asistanlarım (yeni önce) + katalog (kullanıcının dilinde)',
    auth: 'required',
    response: ListAssistantsResponse,
    handler: ({ user, deps }) => deps.assistants.listAssistants(user),
  },
  {
    method: 'get',
    path: '/assistants/covers',
    summary: 'Hazır kapak adresleri (herkes için aynı)',
    auth: 'required',
    response: ListAssistantsCoversResponse,
    handler: ({ res, deps }) => {
      res.setHeader('Cache-Control', 'public, max-age=300');
      return deps.assistants.listAssistantsCovers();
    },
  },
  {
    method: 'post',
    path: '/assistants/covers/generate',
    summary: 'Pro: yapay zekâ ile kapak görseli üret (2 token)',
    auth: 'required',
    premium: true,
    rateLimit: { windowMs: 60000, max: 6 },
    request: { body: CreateAssistantsCoversGenerateBody },
    response: CreateAssistantsCoversGenerateResponse,
    handler: ({ user, body, deps }) => deps.assistants.createAssistantsCoversGenerate(user, body),
  },
  {
    method: 'post',
    path: '/assistants/test',
    summary: 'Pro: taslak asistanı kaydetmeden dene (tek soru, tek cevap)',
    auth: 'required',
    premium: true,
    rateLimit: { windowMs: 60000, max: 20 },
    request: { body: CreateAssistantsTestBody },
    response: CreateAssistantsTestResponse,
    handler: ({ user, body, deps }) => deps.assistants.createAssistantsTest(user, body),
  },
  {
    method: 'post',
    path: '/assistants',
    summary: 'Pro: asistan oluştur (kullanıcı başına en fazla 50)',
    auth: 'required',
    premium: true,
    status: 201,
    rateLimit: { windowMs: 60000, max: 10 },
    request: { body: CreateAssistantsBody },
    response: CreateAssistantsResponse,
    handler: ({ user, body, deps }) => deps.assistants.createAssistants(user, body),
  },
]);
