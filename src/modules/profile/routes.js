'use strict';

const { defineModule } = require('../../core/route');
const { GetMeResponse, UpdateMeBody, UpdateMeResponse, CreateMeSignInMethodsBody, CreateMeSignInMethodsResponse, ListMeNotificationPreferencesResponse, UpdateMeNotificationPreferencesBody, UpdateMeNotificationPreferencesResponse, CreateMeInterestsBody } = require('./schemas');

// Yollar Flutter'ın çağırdığıyla BİREBİR (sözleşme). Handler yalnızca servisi çağırır.
module.exports = defineModule('profile', '', [
  {
    method: 'get',
    path: '/me',
    summary: 'Profile: id = users.id; name = users.display_name (boşsa ""); email = users.email (anonim ',
    auth: 'required',
    response: GetMeResponse,
    handler: ({ user, params, query, body, deps }) => deps.profile.getMe(user, { ...params, ...query, ...body }),
  },
  {
    method: 'patch',
    path: '/me',
    summary: 'Kısmi güncelleme (en az bir alan): name 1–60 (trim) → users.display_name; language ∈ spec.',
    auth: 'required',
    rateLimit: { windowMs: 60000, max: 60 },
    request: { body: UpdateMeBody },
    response: UpdateMeResponse,
    handler: ({ user, params, query, body, deps }) => deps.profile.updateMe(user, { ...params, ...query, ...body }),
  },
  {
    method: 'post',
    path: '/me/sign-in-methods',
    summary: 'Hesap bağlama istemcide yapılır (Firebase linkWithCredential — Apple / Google). Bu uç bağl',
    auth: 'required',
    rateLimit: { windowMs: 60000, max: 10 },
    request: { body: CreateMeSignInMethodsBody },
    response: CreateMeSignInMethodsResponse,
    handler: ({ user, params, query, body, deps }) => deps.profile.createMeSignInMethods(user, { ...params, ...query, ...body }),
  },
  {
    method: 'get',
    path: '/me/notification-preferences',
    summary: 'user_profiles.notif_* → { enabled, reply_ready, image_done, low_tokens, news_campaigns }. ',
    auth: 'required',
    response: ListMeNotificationPreferencesResponse,
    handler: ({ user, params, query, body, deps }) => deps.profile.listMeNotificationPreferences(user, { ...params, ...query, ...body }),
  },
  {
    method: 'patch',
    path: '/me/notification-preferences',
    summary: 'Kısmi güncelleme (5 boolean, en az biri) → güncel tercih nesnesinin tamamı.',
    auth: 'required',
    rateLimit: { windowMs: 60000, max: 60 },
    request: { body: UpdateMeNotificationPreferencesBody },
    response: UpdateMeNotificationPreferencesResponse,
    handler: ({ user, params, query, body, deps }) => deps.profile.updateMeNotificationPreferences(user, { ...params, ...query, ...body }),
  },
  {
    method: 'post',
    path: '/me/interests',
    summary: 'Onboarding ilgi alanları: interests (0–12 öğe, her biri ^[a-z_]{2,32}$) — kullanıcının lis',
    auth: 'required',
    rateLimit: { windowMs: 60000, max: 10 },
    request: { body: CreateMeInterestsBody },
    response: null,
    handler: ({ user, body, deps }) => deps.profile.createMeInterests(user, body),
  },
  {
    method: 'delete',
    path: '/me',
    summary: 'Hesap silme: deps.account.requestDeletion(user) (BE-5) — veri şablonun purge akışıyla sili',
    auth: 'required',
    rateLimit: { windowMs: 60000, max: 3 },
    response: null,
    handler: ({ user, deps }) => deps.profile.removeMe(user),
  },
]);
