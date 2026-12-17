'use strict';

const { createWalletRepository } = require('./repository');
const { AppError, forbidden, unavailable } = require('../../core/errors');

const FREE_DAILY_TOKENS = 10;
/** Pro dönem hakkı: aylık plan (ve elle verilen / eski yıllık) her ay, haftalık plan her yenilemede */
const PLAN_MONTHLY_TOKENS = 800;
const PLAN_WEEKLY_TOKENS = 200;
/** Yıllık plan: her ay 600 token (devretmez) */
const PLAN_YEARLY_TOKENS = 600;
/** Canlı sesli sohbet: haftalıkta son 7 günde 15 dk, aylıkta son 30 günde 45 dk */
const VOICE_WEEKLY_SECONDS = 15 * 60;
const VOICE_MONTHLY_SECONDS = 45 * 60;
/** Yıllık: son 30 günde 30 dk; ücretsiz deneme süresince 5 dk */
const VOICE_YEARLY_SECONDS = 30 * 60;
const VOICE_TRIAL_SECONDS = 5 * 60;
/** Pro'da 0 token'lı (hızlı) modellerle günlük adil kullanım sınırı */
const PRO_DAILY_FAST_MESSAGES = 100;
const TRIAL_TOKENS = 100;
const TRIAL_MAX_DAYS = 7;
/** Geriye uyumluluk: Pro günlük sohbet sınırı artık yalnız hızlı modellerde (PRO_DAILY_FAST_MESSAGES) */
const PRO_DAILY_MESSAGE_CAP = PRO_DAILY_FAST_MESSAGES;
const FREE_DAILY_MESSAGES = 15;
const FREE_DAILY_PHOTOS = 2;
const FREE_TOTAL_IMAGES = 2;
/**
 * Ücretsiz kullanıcı hakları (Pro'da yok). Token harcanmaz; her kullanım free_usage'a yazılır.
 * daily → her UTC gün yenilenir (402 FREE_LIMIT_REACHED) · daily değil → ömür boyu tek deneme (403 PREMIUM_REQUIRED)
 * @type {Record<string, { limit: number, daily: boolean, label: string }>}
 */
const FREE_QUOTAS = {
  message: { limit: FREE_DAILY_MESSAGES, daily: true, label: `Bugünkü ${FREE_DAILY_MESSAGES} mesaj hakkını kullandın` },
  photo: { limit: FREE_DAILY_PHOTOS, daily: true, label: `Bugünkü ${FREE_DAILY_PHOTOS} fotoğraf hakkını kullandın` },
  image: { limit: FREE_TOTAL_IMAGES, daily: false, label: `Ücretsiz ${FREE_TOTAL_IMAGES} görsel üretim hakkını kullandın` },
  image_transform: { limit: 1, daily: false, label: 'Görsel dönüştürücünün ücretsiz deneme hakkını kullandın' },
  compare: { limit: 1, daily: false, label: 'Model karşılaştırmanın ücretsiz deneme hakkını kullandın' },
  web_page: { limit: 1, daily: false, label: 'Web sohbetinin ücretsiz deneme hakkını kullandın' },
  youtube: { limit: 1, daily: false, label: 'YouTube özetinin ücretsiz deneme hakkını kullandın' },
  file_analysis: { limit: 1, daily: false, label: 'Dosya analizinin ücretsiz deneme hakkını kullandın' },
  file_translation: { limit: 1, daily: false, label: 'Dosya çevirisinin ücretsiz deneme hakkını kullandın' },
  mission: { limit: 1, daily: false, label: 'Görevlerin ücretsiz deneme hakkını kullandın' },
};
const DAY_MS = 86_400_000;

/** Kullanıcının dili → i18n JSON'dan başlık (user.locale → en → tr). */
/** Haftalık abonelik mi? (ürün kimliğinden) @param {any} ent */
const isWeekly = (ent) => /weekly/i.test(ent?.product_id ?? '');
/** Yıllık abonelik mi? @param {any} ent */
const isYearly = (ent) => /yearly|annual/i.test(ent?.product_id ?? '');
/** Deneme dönemi mi? Haftalık dışında, bitişe ≤ 7 gün kalan dönem (yıllık 3 günlük deneme). @param {any} ent */
const isTrial = (ent, now = Date.now()) =>
  !isWeekly(ent) && Boolean(ent?.expires_at) && new Date(ent.expires_at).getTime() - now <= TRIAL_MAX_DAYS * DAY_MS;
/** @param {any} ent */
const periodOf = (ent) => (isWeekly(ent) ? 'weekly' : isYearly(ent) ? 'yearly' : 'monthly');
const pick = (i18n, locale) => i18n?.[locale] ?? i18n?.en ?? i18n?.tr ?? '';
const iso = (d) => (d ? new Date(d).toISOString() : null);
const dayKey = (d) => d.toISOString().slice(0, 10);

/** Fiyat yer tutucusu; istemci RevenueCat StoreProduct.priceString ile ezer. */
function money(value, currency, locale, maxFraction) {
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency, ...(maxFraction === undefined ? {} : { maximumFractionDigits: maxFraction }) }).format(value);
  } catch {
    return `${value} ${currency}`;
  }
}

/**
 * Token ekonomisi ve uygulamanın satın alma uçları: bakiye (ücretsiz günlük + Pro aylık + satın alınan), harcama / iade defteri,
 * ürün kataloğu, satın alma / geri yükleme. Diğer modüller deps.wallet.spend / refund / chargeText / balance kullanır.
 * @param {import('../../container').Container} deps
 */
function createService(deps) {
  const repo = createWalletRepository(deps.db);

  /**
   * Tembel yenileme (cüzdan satırı kilitli): ücretsiz günlük tamamlama + Pro dönem hakkı. Değişiklik varsa yazar.
   * @returns {Promise<{ w: any, isPro: boolean, ent: any }>}
   */
  async function load(user, conn) {
    const ents = await deps.entitlements.list(user.id);
    const ent = ents.find((e) => e.entitlement === 'premium') ?? ents[0] ?? null;
    await repo.ensureWallet(user.id, conn);
    const row = await repo.lockWallet(user.id, conn);
    const now = new Date();
    const w = { free: row.free_balance, refilledOn: row.refilled_on, plan: row.plan_balance, planKey: row.plan_period_key, purchased: row.purchased_balance, lastRestoreAt: row.last_restore_at };
    let dirty = false;

    const today = dayKey(now);
    // Günlük ücretsiz token yalnız ücretsiz katmanda; Pro'nun bütçesi plan hakkı (+ satın alınan)
    if (w.refilledOn !== today && !ent) {
      w.free = Math.max(w.free, FREE_DAILY_TOKENS);
      w.refilledOn = today;
      dirty = true;
    }

    if (ent) {
      // Dönem anahtarı: haftalıkta entitlement bitişi (her yenileme yeni dönem); aylık / yıllık / elle
      // verilende bitiş + UTC ay — her ay yeni hak verilir
      const weekly = isWeekly(ent);
      const expires = ent.expires_at ? new Date(ent.expires_at).toISOString() : 'lifetime';
      const key = weekly ? `${expires}|w` : `${expires}|${today.slice(0, 7)}`;
      if (w.planKey !== key) {
        const sameSub = w.planKey?.split('|')[0] === expires;
        const trial = !weekly && !sameSub && ent.expires_at && new Date(ent.expires_at).getTime() - now.getTime() <= TRIAL_MAX_DAYS * DAY_MS;
        w.plan = trial ? TRIAL_TOKENS : weekly ? PLAN_WEEKLY_TOKENS : isYearly(ent) ? PLAN_YEARLY_TOKENS : PLAN_MONTHLY_TOKENS;
        w.planKey = key;
        await repo.addLedger(user.id, w.plan, 'plan_grant', null, conn);
        dirty = true;
      }
    } else if (w.planKey !== null || w.plan !== 0) {
      w.plan = 0;
      w.planKey = null;
      dirty = true;
    }

    if (dirty) await repo.saveWallet(user.id, w, conn);
    return { w, isPro: Boolean(ent), ent };
  }

  /** Bakiyeden düşer: free → plan → purchased. Cüzdan kilitli olmalı.
   * @param {{ reason: string, refId?: string | null }} meta */
  async function deduct(user, cost, meta, conn, st) {
    const { w } = st;
    const { reason, refId } = meta;
    const total = w.free + w.plan + w.purchased;
    if (total < cost) throw new AppError(402, 'INSUFFICIENT_TOKENS', `Bu işlem için ${cost} token gerekiyor`);
    let left = cost;
    for (const k of ['free', 'plan', 'purchased']) {
      const take = Math.min(w[k], left);
      w[k] -= take;
      left -= take;
    }
    await repo.saveWallet(user.id, w, conn);
    await repo.addLedger(user.id, -cost, reason, refId, conn);
    return w.free + w.plan + w.purchased;
  }

  /** Ücretsiz hakkı kullanır (cüzdan kilitli → eşzamanlı isteklerde sayım güvenli); yetmezse 402 / 403.
   * @param {string} kind FREE_QUOTAS anahtarı @param {string | null | undefined} refId @param {number} n */
  async function consumeFree(user, kind, refId, n, conn) {
    const q = FREE_QUOTAS[kind];
    if (!q) throw new Error(`bilinmeyen ücretsiz kota: ${kind}`);
    if (n <= 0) return;
    const since = q.daily ? new Date(`${dayKey(new Date())}T00:00:00.000Z`) : null;
    const used = await repo.countFreeUsage(user.id, kind, since, conn);
    if (used + n > q.limit) {
      if (q.daily) throw new AppError(402, 'FREE_LIMIT_REACHED', `${q.label}; sınırsız kullanım için Pro'ya geç`);
      throw forbidden(`${q.label}; devam etmek için Pro'ya geç`, 'PREMIUM_REQUIRED');
    }
    await repo.addFreeUsage(user.id, kind, refId ?? null, n, conn);
  }

  /** @param {any} user @param {import('mysql2/promise').PoolConnection} [conn] */
  async function refresh(user, conn) {
    if (!conn) return deps.db.tx((c) => refresh(user, c));
    const { w, isPro } = await load(user, conn);
    return { free: w.free, plan: w.plan, purchased: w.purchased, total: w.free + w.plan + w.purchased, isPro };
  }

  /** Canlı sesli sohbet hakkı: plan penceresindeki (7 / 30 gün) kullanım düşülür. @param {string} userId @param {any} ent */
  async function voiceAllowance(userId, ent) {
    const weekly = isWeekly(ent);
    const limit = isTrial(ent) ? VOICE_TRIAL_SECONDS
      : weekly ? VOICE_WEEKLY_SECONDS : isYearly(ent) ? VOICE_YEARLY_SECONDS : VOICE_MONTHLY_SECONDS;
    const since = new Date(Date.now() - (weekly ? 7 : 30) * DAY_MS);
    const used = await repo.voiceSecondsSince(userId, since);
    return { limit, used, left: Math.max(0, limit - used) };
  }

  /** Mağaza adı: entitlement mağazası → son satın alma → "App Store". */
  function storeName(raw) {
    if (!raw) return null;
    return /play/i.test(raw) ? 'Google Play' : 'App Store';
  }

  async function overview(user) {
    // used → anasayfadaki "kalan hak" halkası; yalnızca ücretsizde anlamlı (Pro'da null döner). Paralel: gecikme eklemez.
    const [{ w, ent }, rows, used] = await Promise.all([
      deps.db.tx((c) => load(user, c)),
      repo.recentPurchases(user.id),
      repo.countFreeUsage(user.id, 'message', new Date(`${dayKey(new Date())}T00:00:00.000Z`)),
    ]);
    const expires = ent?.expires_at ? new Date(ent.expires_at) : null;
    const trial = ent && isTrial(ent);
    const voice = ent ? await voiceAllowance(user.id, ent) : null;
    return {
      plan: ent ? 'pro' : 'free',
      token_balance: w.free + w.plan + w.purchased,
      messages_left: ent ? null : Math.max(0, FREE_DAILY_MESSAGES - used),
      messages_limit: ent ? null : FREE_DAILY_MESSAGES,
      store: storeName(ent?.store) ?? storeName(rows[0]?.store) ?? 'App Store',
      renews_at: iso(expires),
      trial_ends_at: trial ? iso(expires) : null,
      last_restore_at: iso(w.lastRestoreAt),
      plan_period: ent ? periodOf(ent) : null,
      voice_seconds_left: voice ? voice.left : null,
      voice_seconds_limit: voice ? voice.limit : null,
      purchases: rows.map((p) => ({
        id: p.id,
        title: p.title_i18n ? pick(p.title_i18n, user.locale) : p.product_id,
        token_amount: p.token_amount ?? null,
        purchased_at: iso(p.created_at),
        price_label: null,
      })),
    };
  }

  /** RevenueCat'ten doğrulanmış durumu içe alır (BE-12: istemciye güvenilmez). */
  async function sync(user) {
    if (!deps.revenueCat.enabled) throw unavailable('Satın alma servisi yapılandırılmamış', 'BILLING_NOT_CONFIGURED');
    try {
      await deps.billing.syncFromRevenueCat(user.id);
    } catch (err) {
      deps.logger.error('wallet_sync_failed', { userId: user.id, err });
      throw unavailable('Satın alma doğrulanamadı, birazdan tekrar dene', 'BILLING_UNAVAILABLE');
    }
  }

  return {
    FREE_DAILY_TOKENS,
    PLAN_MONTHLY_TOKENS,
    PLAN_WEEKLY_TOKENS,
    TRIAL_TOKENS,
    PRO_DAILY_MESSAGE_CAP,
    FREE_QUOTAS,
    refresh,

    /** Ücretsiz kullanıcıda `kind` hakkından düşer ve true döner; Pro'da hiçbir şey yapmaz, false döner (çağıran token yoluna geçer).
     * @param {any} user @param {string} kind @param {{ refId?: string | null, n?: number }} [meta] @param {import('mysql2/promise').PoolConnection} [conn]
     * @returns {Promise<boolean>} */
    async useFree(user, kind, meta = {}, conn) {
      if (!conn) return deps.db.tx((c) => this.useFree(user, kind, meta, c));
      const st = await load(user, conn);
      if (st.isPro) return false;
      if (!kind) throw forbidden('Bu özellik Pro üyelere açık', 'PREMIUM_REQUIRED');
      await consumeFree(user, kind, meta.refId, meta.n ?? 1, conn);
      return true;
    },

    /** @param {any} user */
    async balance(user) {
      return (await refresh(user)).total;
    },

    /** Token harcar (free → plan → purchased); yetmezse 402. Yeni toplam bakiyeyi döner.
     * @param {any} user @param {number} cost @param {{ reason: string, refId?: string | null }} meta @param {import('mysql2/promise').PoolConnection} [conn]
     * @returns {Promise<number>} */
    async spend(user, cost, meta, conn) {
      if (!conn) return deps.db.tx((c) => this.spend(user, cost, meta, c));
      const st = await load(user, conn);
      if (cost <= 0) return st.w.free + st.w.plan + st.w.purchased;
      return deduct(user, cost, meta, conn, st);
    },

    /** Dış servis hatası / iptalde token iadesi (purchased_balance'a).
     * @param {any} user @param {number} cost @param {{ reason?: string, refId?: string | null, quotaRef?: string | null }} [meta] */
    async refund(user, cost, meta = {}) {
      // ücretsiz hak da geri verilir (iş kimliğiyle yazılmış kullanımlar)
      const quotaRef = 'quotaRef' in meta ? meta.quotaRef : meta.refId; // quotaRef: null → hak geri verilmez
      if (quotaRef) await repo.releaseFreeUsage(user.id, quotaRef);
      if (cost <= 0) return;
      await deps.db.tx((c) => repo.addPurchased(user.id, cost, 'refund', meta.refId ?? null, c));
    },

    /** Metin mesajı ücreti: Pro → modelin token_cost'u (0 ise hızlı model: günde PRO_DAILY_FAST_MESSAGES, sonra 429);
     * ücretsiz → token yok, günlük mesaj hakkı (+ fotoğraf hakkı) düşer. Ücreti döner.
     * @param {any} user @param {{ token_cost?: number }} model @param {{ reason: string, refId?: string | null, quotaRef?: string, photos?: number }} meta quotaRef: hak kaydının kimliği (yoksa refId) @param {import('mysql2/promise').PoolConnection} [conn]
     * @returns {Promise<number>} */
    async chargeText(user, model, meta, conn) {
      if (!conn) return deps.db.tx((c) => this.chargeText(user, model, meta, c));
      const st = await load(user, conn);
      if (st.isPro) {
        const dayStart = new Date(`${dayKey(new Date())}T00:00:00.000Z`);
        const cost = Math.max(0, Number(model?.token_cost ?? 0));
        if (cost > 0) {
          await deduct(user, cost, meta, conn, st);
          return cost;
        }
        const used = await repo.countFreeSince(user.id, dayStart, conn);
        if (used >= PRO_DAILY_FAST_MESSAGES) {
          throw new AppError(429, 'DAILY_LIMIT', 'Hızlı modellerde günlük sınıra ulaştın; diğer modellerle devam edebilir ya da yarın tekrar deneyebilirsin');
        }
        await repo.addLedger(user.id, 0, meta.reason, meta.refId ?? null, conn);
        return 0;
      }
      const quotaRef = meta.quotaRef ?? meta.refId;
      await consumeFree(user, 'message', quotaRef, 1, conn);
      await consumeFree(user, 'photo', quotaRef, meta.photos ?? 0, conn);
      return 0;
    },

    /** Canlı sesli sohbet için kalan saniye (Pro değilse null). @param {any} user */
    async voiceSecondsLeft(user) {
      const ents = await deps.entitlements.list(user.id);
      const ent = ents.find((e) => e.entitlement === 'premium') ?? ents[0] ?? null;
      return ent ? (await voiceAllowance(user.id, ent)).left : null;
    },

    /** Biten görüşmenin süresini yazar. @param {any} user @param {number} seconds */
    async recordVoice(user, seconds) {
      const s = Math.max(0, Math.round(seconds));
      if (s > 0) await repo.addVoiceUsage(user.id, s);
    },

    /** GET /me/billing @param {any} user */
    getMeBilling(user) {
      return overview(user);
    },

    /** GET /billing/products — katalog önbellekli (herkese aynı), başlık kullanıcının dilinde. @param {any} user */
    async listBillingProducts(user) {
      const rows = await deps.cache.wrap('billing:products', 300, () => repo.activeProducts(), ['billing_products']);
      const locale = user.locale || 'en';
      return {
        items: rows.map((p) => {
          const value = Number(p.ref_price_value);
          return {
            id: p.id,
            kind: p.kind,
            title: pick(p.title_i18n, locale),
            price_label: money(value, p.ref_currency, locale),
            price_value: value,
            currency: p.ref_currency,
            token_amount: p.token_amount ?? null,
            trial_days: p.trial_days ?? null,
            savings_percent: p.savings_percent ?? null,
            monthly_equivalent_label: p.kind === 'annual_plan' ? money(value / 12, p.ref_currency, locale, 0) : null,
            voice_minutes: { weekly_plan: VOICE_WEEKLY_SECONDS, monthly_plan: VOICE_MONTHLY_SECONDS, annual_plan: VOICE_YEARLY_SECONDS }[p.kind] / 60 || null,
          };
        }),
        next_cursor: null,
      };
    },

    /** POST /billing/purchases — satın alma RevenueCat'te doğrulanır; token yalnızca oradan gelir.
     * @param {any} user @param {{ product_id: string }} input */
    async createBillingPurchases(user, input) {
      if (!(await repo.findProduct(input.product_id))) throw new AppError(422, 'UNKNOWN_PRODUCT', 'Bilinmeyen ürün');
      await sync(user);
      return overview(user);
    },

    /** POST /billing/restore @param {any} user */
    async restoreBilling(user) {
      await sync(user);
      await repo.markRestore(user.id);
      return overview(user);
    },
  };
}

module.exports = {
  createService, FREE_DAILY_TOKENS, PLAN_MONTHLY_TOKENS, PLAN_WEEKLY_TOKENS, PLAN_YEARLY_TOKENS, TRIAL_TOKENS, PRO_DAILY_MESSAGE_CAP,
  PRO_DAILY_FAST_MESSAGES, FREE_DAILY_MESSAGES, FREE_DAILY_PHOTOS, FREE_TOTAL_IMAGES, FREE_QUOTAS,
  VOICE_WEEKLY_SECONDS, VOICE_MONTHLY_SECONDS, VOICE_YEARLY_SECONDS, VOICE_TRIAL_SECONDS, isWeekly, isYearly,
};
