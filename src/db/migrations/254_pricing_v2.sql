-- Fiyatlandırma v2: yalnızca haftalık + aylık plan (yıllık kapanır), token paketleri ek satın alma olarak kalır.
-- Pro'da sohbet model başına token harcar (hızlı modeller 0, günde 100 mesaj adil kullanım),
-- ücretsiz katmanda yalnızca hızlı modeller açık. Canlı sesli sohbet dakika kotasıyla.

ALTER TABLE billing_products MODIFY kind ENUM('annual_plan','monthly_plan','weekly_plan','token_pack') NOT NULL;

INSERT INTO billing_products (id, kind, title_i18n, token_amount, trial_days, savings_percent, ref_price_value, ref_currency, sort_order, is_active) VALUES
('getchaty_premium_weekly', 'weekly_plan', '{"tr": "Haftalık", "en": "Weekly", "de": "Wöchentlich", "fr": "Hebdomadaire", "es": "Semanal", "it": "Settimanale", "pt": "Semanal", "ja": "週間", "ko": "주간", "zh": "每周", "ru": "Недельный", "hi": "साप्ताहिक"}', 200, NULL, NULL, 149.99, 'TRY', 1, 1)
ON DUPLICATE KEY UPDATE kind = VALUES(kind), title_i18n = VALUES(title_i18n), token_amount = VALUES(token_amount), ref_price_value = VALUES(ref_price_value), sort_order = VALUES(sort_order), is_active = 1;

UPDATE billing_products SET ref_price_value = 449.99, token_amount = 800, trial_days = NULL, savings_percent = NULL, sort_order = 2, is_active = 1 WHERE id = 'getchaty_premium_monthly';
UPDATE billing_products SET is_active = 0 WHERE id = 'getchaty_premium_yearly';
UPDATE billing_products SET ref_price_value = 79.99, sort_order = 3 WHERE id = 'getchaty_tokens_100';
UPDATE billing_products SET ref_price_value = 349.99, sort_order = 4 WHERE id = 'getchaty_tokens_500';
UPDATE billing_products SET ref_price_value = 899.99, sort_order = 5 WHERE id = 'getchaty_tokens_1500';

-- Model başına token (1 token ≈ 0,004 $ iç maliyet). 0 = hızlı model: ücretsizde açık, Pro'da adil kullanım sınırıyla bedava.
UPDATE ai_models SET token_cost = 0, requires_premium = 0 WHERE id IN ('deepseek-v4-1-flash', 'gpt-5-4-nano', 'gemini-3-8-flash');
UPDATE ai_models SET token_cost = 1, requires_premium = 1 WHERE id IN ('gpt-5-6-luna', 'gpt-5-4-mini', 'gemini-3-6-flash', 'kimi-k3', 'deepseek-v4-pro');
UPDATE ai_models SET token_cost = 2, requires_premium = 1 WHERE id IN ('claude-haiku-5-5');
UPDATE ai_models SET token_cost = 4, requires_premium = 1 WHERE id IN ('gpt-6-astra', 'gemini-4-argon', 'gpt-5-6-sol', 'claude-sonnet-5-5', 'gpt-5-6-terra', 'gpt-5-6', 'claude-sonnet-5', 'gemini-3-pro');
-- Ücretsiz katmanın fotoğraf hakkı için: GPT-5 nano ve Gemini Flash-Lite görsel okuyabilir
UPDATE ai_models SET capabilities = JSON_ARRAY_APPEND(capabilities, '$', 'vision')
WHERE id IN ('gpt-5-4-nano', 'gemini-3-8-flash') AND NOT JSON_CONTAINS(capabilities, '"vision"');
-- Opus 4.1 (15/75 $) yerine Opus 5.5 (4/20 $): aynı sınıf, ~4 kat ucuz
UPDATE ai_models SET token_cost = 6, requires_premium = 1, upstream_model = 'anthropic/claude-opus-5.5' WHERE id IN ('claude-opus-5-5', 'claude-fable-5-1');

-- Canlı sesli sohbet kullanımı (dakika kotası: haftalık 15 dk / 7 gün, aylık 45 dk / 30 gün)
CREATE TABLE IF NOT EXISTS voice_usage (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  seconds INT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_voice_usage_user (user_id, created_at),
  CONSTRAINT fk_voice_usage_user_id FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
