'use strict';

const { z } = require('zod');

// Yanıt şemaları Flutter mock JSON'unun (billing_overview.json, billing_products.json) birebir karşılığı.

const Purchase = z.object({
  id: z.string(),
  title: z.string(),
  token_amount: z.number().int().nullable(),
  purchased_at: z.string(),
  price_label: z.string().nullable(),
});

// GET /me/billing, POST /billing/purchases, POST /billing/restore — mock: assets/mock/billing_overview.json
const BillingOverview = z.object({
  plan: z.enum(['free', 'pro']),
  token_balance: z.number().int(),
  /** Ücretsiz kullanıcının bugün kalan mesaj hakkı (UTC gün); Pro'da null */
  messages_left: z.number().int().nullable(),
  messages_limit: z.number().int().nullable(),
  store: z.string(),
  renews_at: z.string().nullable(),
  trial_ends_at: z.string().nullable(),
  last_restore_at: z.string().nullable(),
  /** Pro planının dönemi (haftalık / aylık / yıllık); ücretsizde null */
  plan_period: z.enum(['weekly', 'monthly', 'yearly']).nullable(),
  /** Canlı sesli sohbet: plan penceresinde (7 / 30 gün) kalan ve toplam saniye; ücretsizde null */
  voice_seconds_left: z.number().int().nullable(),
  voice_seconds_limit: z.number().int().nullable(),
  purchases: z.array(Purchase),
});

const GetMeBillingResponse = BillingOverview;

const Product = z.object({
  id: z.string(),
  kind: z.enum(['annual_plan', 'monthly_plan', 'weekly_plan', 'token_pack']),
  title: z.string(),
  price_label: z.string(),
  price_value: z.number(),
  currency: z.string(),
  token_amount: z.number().int().nullable(),
  trial_days: z.number().int().nullable(),
  savings_percent: z.number().int().nullable(),
  monthly_equivalent_label: z.string().nullable(),
  /** Planın canlı sesli sohbet dakikası (paketlerde null) */
  voice_minutes: z.number().int().nullable(),
});

// GET /billing/products — mock: assets/mock/billing_products.json
const ListBillingProductsResponse = z.object({
  items: z.array(Product),
  next_cursor: z.string().nullable(),
});

const CreateBillingPurchasesBody = z.object({ product_id: z.string().trim().min(1).max(64) }).strict();
const CreateBillingPurchasesResponse = BillingOverview;

const RestoreBillingBody = z.object({}).strict();
const RestoreBillingResponse = BillingOverview;

module.exports = { GetMeBillingResponse, ListBillingProductsResponse, CreateBillingPurchasesBody, CreateBillingPurchasesResponse, RestoreBillingBody, RestoreBillingResponse };
