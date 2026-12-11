'use strict';

const { defineModule } = require('../../core/route');
const { CreateAuthAppleBody, CreateAuthGoogleBody, AuthTokenResponse } = require('./schemas');

// Yollar Flutter'ın çağırdığıyla BİREBİR (sözleşme). Handler yalnızca servisi çağırır.
module.exports = defineModule('session', '', [
  {
    method: 'post',
    path: '/auth/apple',
    summary: 'Apple ile giriş: Firebase ID token doğrulanır, kullanıcı oluşturulur / güncellenir',
    auth: 'none',
    rateLimit: { windowMs: 60_000, max: 20 },
    request: { body: CreateAuthAppleBody },
    response: AuthTokenResponse,
    handler: async ({ body, deps }) => {
      const { access_token, refresh_token } = await deps.session.signInWithProvider(body.identity_token, 'apple.com');
      return { access_token, refresh_token };
    },
  },
  {
    method: 'post',
    path: '/auth/google',
    summary: 'Google ile giriş: Firebase ID token doğrulanır, kullanıcı oluşturulur / güncellenir',
    auth: 'none',
    rateLimit: { windowMs: 60_000, max: 20 },
    request: { body: CreateAuthGoogleBody },
    response: AuthTokenResponse,
    handler: async ({ body, deps }) => {
      const { access_token, refresh_token } = await deps.session.signInWithProvider(body.id_token, 'google.com');
      return { access_token, refresh_token };
    },
  },
  {
    method: 'post',
    path: '/auth/logout',
    summary: 'Çıkış (sunucuda oturum yok: veri yazmaz; asıl çıkış istemcide)',
    auth: 'required',
    rateLimit: { windowMs: 60_000, max: 30 },
    response: null,
    handler: async () => null,
  },
]);
