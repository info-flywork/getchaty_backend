'use strict';

const { createProfileRepository } = require('./repository');
const { AppError, notFound } = require('../../core/errors');

/** users.auth_provider → istemcinin sign_in_method değeri */
/** @type {Record<string, string>} */
const METHOD_OF_PROVIDER = { apple: 'apple', google: 'google', email: 'email_password' };
/** Firebase providerData.providerId → istemci yöntemi */
/** @type {Record<string, string>} */
const METHOD_OF_FIREBASE = { 'apple.com': 'apple', 'google.com': 'google', password: 'email_password' };
/** @type {Record<string, string>} */
const PROVIDER_OF_METHOD = { apple: 'apple', google: 'google', email_password: 'email' };
/** Spec'te açık giriş yöntemleri (spec.authProviders) */
const ENABLED_METHODS = new Set(['apple', 'google']);

/**
 * Uygulamanın /me uçları: profil (ad, avatar, dil, bekleyen e-posta), giriş yöntemleri, ilgi alanları, bildirim tercihleri, sayaçlar (sohbet / görsel / asistan — satırda), davet bağlantısı, hesap silme. — iş kuralları (design.json behavior). register.js `deps.profile` olarak kaydeder.
 * @param {import('../../container').Container} deps
 */
function createService(deps) {
  const repo = createProfileRepository(deps.db);

  /** Profile nesnesi (GET /me ile aynı şekil)
   * @param {any} user @param {{ linked?: string[] }} [opts] */
  async function build(user, { linked } = {}) {
    let [row, wallet] = await Promise.all([repo.one(user.id), deps.wallet.refresh(user)]);
    if (!row) throw notFound('Kullanıcı bulunamadı');
    if (!row.profile_id) {
      await repo.ensure(user.id);
      row = await repo.one(user.id);
    }
    const guest = row.auth_provider === 'anonymous';
    const known = row.auth_provider in METHOD_OF_PROVIDER;
    const method = METHOD_OF_PROVIDER[row.auth_provider] ?? 'apple';
    const base = (deps.config.PUBLIC_BASE_URL ?? '').replace(/\/+$/, '');
    return {
      id: row.id,
      name: row.display_name ?? '',
      email: guest ? '' : row.email ?? '',
      avatar_url: row.avatar_full ? deps.storage.url(row.avatar_full) : row.photo_url ?? null,
      avatar_thumb_url: row.avatar_thumb ? deps.storage.url(row.avatar_thumb) : null,
      avatar_media_id: row.avatar_media_id ?? null,
      plan: wallet.isPro ? 'pro' : 'free',
      token_balance: wallet.total,
      chat_count: row.chat_count,
      image_count: row.image_count,
      assistant_count: row.assistant_count,
      sign_in_method: method,
      linked_methods: linked ?? (known ? [method] : []),
      pending_email: row.pending_email ?? null,
      invite_url: `${base}/davet/${row.invite_code}`,
      is_guest: guest,
    };
  }

  /** @param {any} row */
  const prefsOf = (row) => ({
    enabled: Boolean(row.notif_enabled),
    reply_ready: Boolean(row.notif_reply_ready),
    image_done: Boolean(row.notif_image_done),
    low_tokens: Boolean(row.notif_low_tokens),
    news_campaigns: Boolean(row.notif_news_campaigns),
  });

  /** @param {any} user */
  async function prefs(user) {
    let row = await repo.notifications(user.id);
    if (!row) {
      await repo.ensure(user.id);
      row = await repo.notifications(user.id);
    }
    return prefsOf(row);
  }

  return {
    /** Sayaç (BE-26): diğer modüller aynı transaction'da çağırır; alt sınır 0
     * @param {string} userId @param {'chat_count' | 'image_count' | 'assistant_count'} column @param {number} delta
     * @param {import('mysql2/promise').PoolConnection} [conn] */
    bump(userId, column, delta, conn) {
      return repo.bump(userId, column, delta, conn);
    },

    /** GET /me
     * @param {any} user @param {any} [_input] */
    getMe(user, _input) {
      return build(user);
    },

    /** PATCH /me — kısmi güncelleme, güncel Profile döner
     * @param {any} user @param {any} input */
    async updateMe(user, input) {
      if (input.avatar_media_id) {
        const media = await deps.media.owned(user, input.avatar_media_id);
        if (!media) throw new AppError(404, 'MEDIA_NOT_FOUND', 'Görsel bulunamadı');
      }
      await repo.ensure(user.id);
      await repo.updateUser(user.id, { display_name: input.name, locale: input.language });
      await repo.updateProfile(user.id, { avatar_media_id: input.avatar_media_id, pending_email: input.email });
      return build({ ...user, locale: input.language ?? user.locale });
    },

    /** POST /me/sign-in-methods — bağlama sonrası Firebase'den yöntemleri tazeler
     * @param {any} user @param {any} input */
    async createMeSignInMethods(user, input) {
      if (!ENABLED_METHODS.has(input.method)) throw new AppError(422, 'METHOD_NOT_ENABLED', 'Bu giriş yöntemi kapalı');
      /** @type {any} */
      const fb = deps.firebaseUsers;
      /** @type {string[]} */
      let linked;
      /** @type {string | null} */
      let fbEmail = null;
      if (typeof fb.getUser === 'function') {
        const fu = await fb.getUser(user.firebase_uid);
        linked = (fu?.providerData ?? []).map((/** @type {any} */ p) => METHOD_OF_FIREBASE[p.providerId]).filter(Boolean);
        fbEmail = fu?.email ?? null;
      } else {
        // Firebase Admin okuması yoksa elimizdeki tek bilgi: kullanıcının mevcut sağlayıcısı
        const cur = METHOD_OF_PROVIDER[user.auth_provider];
        linked = cur ? [cur] : [];
      }
      if (!linked.includes(input.method)) throw new AppError(409, 'METHOD_NOT_LINKED', 'Bu yöntem hesabına bağlı değil');
      await repo.updateUser(user.id, {
        auth_provider: PROVIDER_OF_METHOD[input.method],
        ...(fbEmail ? { email: fbEmail } : {}),
      });
      return build(user, { linked: [...new Set(linked)] });
    },

    /** GET /me/notification-preferences
     * @param {any} user @param {any} [_input] */
    listMeNotificationPreferences(user, _input) {
      return prefs(user);
    },

    /** PATCH /me/notification-preferences
     * @param {any} user @param {any} input */
    async updateMeNotificationPreferences(user, input) {
      await repo.ensure(user.id);
      await repo.setNotifications(user.id, input);
      return prefs(user);
    },

    /** POST /me/interests — liste tamamen değişir (yinelenenler tekilleşir)
     * @param {any} user @param {{ interests: string[] }} input */
    async createMeInterests(user, input) {
      await repo.replaceInterests(user.id, [...new Set(input.interests)]);
      return null;
    },

    /** DELETE /me — hesap silme (BE-5)
     * @param {any} user */
    async removeMe(user) {
      await deps.account.requestDeletion(user);
      return null;
    },
  };
}

module.exports = { createService };
