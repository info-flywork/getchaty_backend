'use strict';

const { AppError, unauthorized } = require('../../core/errors');
const { isInvalidTokenError } = require('../../core/auth');

/**
 * Giriş uçları: şablonun Firebase doğrulaması ve deps.users.syncFromToken üzerine ince sarmalayıcı.
 * Sunucuda oturum tablosu yok; access_token = doğrulanan Firebase ID token, refresh_token = '' (yenilemeyi istemci SDK'sı yapar).
 * register.js `deps.session` olarak kaydeder.
 * @param {import('../../container').Container} deps
 */
function createService(deps) {
  return {
    /**
     * @param {string} idToken @param {'apple.com' | 'google.com'} expectedProvider
     * @returns {Promise<{ user: any, access_token: string, refresh_token: string }>}
     */
    async signInWithProvider(idToken, expectedProvider) {
      let decoded;
      try {
        decoded = await deps.verifier.verify(idToken, { checkRevoked: true });
      } catch (err) {
        if (isInvalidTokenError(err)) throw unauthorized('Giriş doğrulanamadı, tekrar dene');
        deps.logger.error('auth_verifier_unavailable', { err });
        throw new AppError(503, 'AUTH_UNAVAILABLE', 'Giriş servisine ulaşılamıyor, birazdan tekrar dene');
      }
      // Anonim hesap istemcide linkWithCredential ile bağlandıysa uid aynı kalır → aynı kullanıcı
      if (decoded.firebase?.sign_in_provider !== expectedProvider) {
        throw new AppError(422, 'PROVIDER_MISMATCH', 'Giriş sağlayıcısı beklenenle uyuşmuyor');
      }
      const { user } = await deps.users.syncFromToken(decoded);
      if (user.deleted_at) throw unauthorized('Bu hesap silindi', 'ACCOUNT_DELETED');
      return { user, access_token: idToken, refresh_token: '' };
    },
  };
}

module.exports = { createService };
