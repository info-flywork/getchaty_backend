'use strict';

const { defineModule } = require('../../core/route');
const { ListChatsMessagesParams, ListChatsMessagesQuery, ListChatsMessagesResponse, CreateChatsMessagesParams, CreateChatsMessagesBody, CreateChatsMessagesResponse, CreateChatsMessagesRegenerateParams, CreateChatsMessagesRegenerateBody, CreateChatsMessagesRegenerateResponse, CreateChatsMessagesTransformParams, CreateChatsMessagesTransformBody, CreateChatsMessagesTransformResponse, UpdateChatsMessagesFeedbackParams, UpdateChatsMessagesFeedbackBody, CreateChatsExportBody, CreateChatsExportResponse } = require('./schemas');

// Yollar Flutter'ın çağırdığıyla BİREBİR (sözleşme). Handler yalnızca servisi çağırır.
module.exports = defineModule('messages', '', [
  {
    method: 'get',
    path: '/chats/:id/messages',
    summary: 'Sohbetin mesajları created_at ASC (en yeni sayfa önce: imleçle geriye — cursor = created_a',
    auth: 'required',
    request: { params: ListChatsMessagesParams, query: ListChatsMessagesQuery },
    response: ListChatsMessagesResponse,
    handler: ({ user, params, query, body, deps }) => deps.messages.listChatsMessages(user, { ...params, ...query, ...body }),
  },
  {
    method: 'post',
    path: '/chats/:id/messages',
    summary: 'Yanıt üret (SENKRON — sözleşme cevabı yanıt mesajıdır): 1) sohbet sahipliği; model = chat.',
    auth: 'required',
    rateLimit: { windowMs: 60000, max: 20 },
    request: { params: CreateChatsMessagesParams, body: CreateChatsMessagesBody },
    response: CreateChatsMessagesResponse,
    status: 201,
    handler: ({ user, params, query, body, deps }) => deps.messages.createChatsMessages(user, { ...params, ...query, ...body }),
  },
  {
    method: 'post',
    path: '/chats/:id/messages/:messageId/regenerate',
    summary: 'messageId sohbetin bir assistant mesajı olmalı (değilse 404). Aynı bağlamla (o mesajdan ön',
    auth: 'required',
    rateLimit: { windowMs: 60000, max: 20 },
    request: { params: CreateChatsMessagesRegenerateParams, body: CreateChatsMessagesRegenerateBody },
    response: CreateChatsMessagesRegenerateResponse,
    handler: ({ user, params, query, body, deps }) => deps.messages.createChatsMessagesRegenerate(user, { ...params, ...query, ...body }),
  },
  {
    method: 'post',
    path: '/chats/:id/messages/:messageId/transform',
    summary: 'Akıllı aksiyon: action improve|shorten|expand|translate|change_tone|bulletize (SmartAction',
    auth: 'required',
    rateLimit: { windowMs: 60000, max: 20 },
    request: { params: CreateChatsMessagesTransformParams, body: CreateChatsMessagesTransformBody },
    response: CreateChatsMessagesTransformResponse,
    status: 201,
    handler: ({ user, params, query, body, deps }) => deps.messages.createChatsMessagesTransform(user, { ...params, ...query, ...body }),
  },
  {
    method: 'patch',
    path: '/chats/:id/messages/:messageId/feedback',
    summary: 'feedback none|liked|disliked → yalnızca assistant mesajı (değilse 422 NOT_ASSISTANT_MESSAG',
    auth: 'required',
    rateLimit: { windowMs: 60000, max: 60 },
    request: { params: UpdateChatsMessagesFeedbackParams, body: UpdateChatsMessagesFeedbackBody },
    response: null,
    handler: ({ user, params, query, body, deps }) => deps.messages.updateChatsMessagesFeedback(user, { ...params, ...query, ...body }),
  },
  {
    method: 'post',
    path: '/chats/export',
    summary: 'Kullanıcının bütün (silinmemiş) sohbetlerini ve mesajlarını JSON olarak dışa aktarır: sohb',
    auth: 'required',
    rateLimit: { windowMs: 3600000, max: 3 },
    request: { body: CreateChatsExportBody },
    response: CreateChatsExportResponse,
    handler: ({ user, params, query, body, deps }) => deps.messages.createChatsExport(user, { ...params, ...query, ...body }),
  },
]);
