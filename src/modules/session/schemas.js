'use strict';

const { z } = require('zod');

// Yanıt şemaları Flutter mock'unun (auth_token.json) birebir karşılığı. Gövdeler .strict(): fazladan alan 422.

// POST /auth/apple — gövde: Firebase Auth (Apple sağlayıcısı) girişinden sonra alınan Firebase ID token
const CreateAuthAppleBody = z.object({ identity_token: z.string().min(20).max(4096) }).strict();

// POST /auth/google
const CreateAuthGoogleBody = z.object({ id_token: z.string().min(20).max(4096) }).strict();

// mock: assets/mock/auth_token.json
const AuthTokenResponse = z.object({
  access_token: z.string(),
  refresh_token: z.string(),
});

module.exports = { CreateAuthAppleBody, CreateAuthGoogleBody, AuthTokenResponse };
