-- wallet modülü (blok 110). Üretildi: tools/backend_stub.py — tasarımdaki tablolar; TODO(f2f) olan yerleri tamamla.
CREATE TABLE token_wallets (
  user_id CHAR(36) PRIMARY KEY,
  -- ücretsiz günlük hak (her UTC gün FREE_DAILY_TOKENS'a tamamlanır)
  free_balance INT NOT NULL DEFAULT 0,
  free_refilled_on DATE NULL,
  -- Pro aylık hak (dönem değişince sıfırlanıp yeniden verilir)
  plan_balance INT NOT NULL DEFAULT 0,
  -- hakkın verildiği entitlement expires_at (ISO); değişince yeni dönem
  plan_period_key VARCHAR(40) NULL,
  -- token paketleri (süresiz)
  purchased_balance INT NOT NULL DEFAULT 0,
  last_restore_at DATETIME(3) NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_token_wallets_user_id FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE token_ledger (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  -- eksi harcama, artı iade / hak / satın alma
  delta INT NOT NULL,
  -- chat, compare, image, video, transform, youtube, file_analysis, file_translation, mission, web_chat, assistant_test, cover, refund, purchase, plan_grant
  reason VARCHAR(32) NOT NULL,
  -- mesaj / iş / medya kimliği
  ref_id VARCHAR(64) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  KEY ix_token_ledger_1 (user_id, created_at),
  CONSTRAINT fk_token_ledger_user_id FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE billing_products (
  -- mağaza ürün kimliği (storeProducts ile aynı)
  id VARCHAR(64) PRIMARY KEY,
  kind ENUM('annual_plan','monthly_plan','token_pack') NOT NULL,
  -- i18n JSON NOT NULL — {"tr": {...}, "en": {...}, …} 12 dilin hepsi (spec.locales); okurken user.locale → en → tr sırasıyla düşer
  title_i18n JSON NOT NULL,
  token_amount INT NULL,
  trial_days INT NULL,
  savings_percent INT NULL,
  -- yer tutucu (TRY); gerçek fiyat mağazadan (RevenueCat SDK)
  ref_price_value DECIMAL(10,2) NOT NULL,
  ref_currency CHAR(3) NOT NULL DEFAULT 'TRY',
  sort_order INT NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  KEY ix_billing_products_1 (is_active, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Satın alma listesi (son 20) sıralamayı indeksten alsın
ALTER TABLE purchases ADD KEY ix_purchases_user_created (user_id, created_at);

-- Ürün kataloğu tohumu (id'ler storeProducts ile aynı; fiyat yer tutucu — gerçek fiyat mağazadan)
INSERT INTO billing_products (id, kind, title_i18n, token_amount, trial_days, savings_percent, ref_price_value, ref_currency, sort_order, is_active) VALUES
('getchaty_premium_yearly', 'annual_plan', '{"tr": "Yıllık", "en": "Yearly", "de": "Jährlich", "fr": "Annuel", "es": "Anual", "it": "Annuale", "pt": "Anual", "ja": "年間", "ko": "연간", "zh": "年度", "ru": "Годовой", "hi": "वार्षिक"}', NULL, 3, 50, 1499.99, 'TRY', 1, 1),
('getchaty_premium_monthly', 'monthly_plan', '{"tr": "Aylık", "en": "Monthly", "de": "Monatlich", "fr": "Mensuel", "es": "Mensual", "it": "Mensile", "pt": "Mensal", "ja": "月間", "ko": "월간", "zh": "月度", "ru": "Месячный", "hi": "मासिक"}', NULL, NULL, NULL, 249.99, 'TRY', 2, 1),
('getchaty_tokens_100', 'token_pack', '{"tr": "100 token", "en": "100 tokens", "de": "100 Token", "fr": "100 jetons", "es": "100 tokens", "it": "100 token", "pt": "100 tokens", "ja": "100トークン", "ko": "100 토큰", "zh": "100 个代币", "ru": "100 токенов", "hi": "100 टोकन"}', 100, NULL, NULL, 49.99, 'TRY', 3, 1),
('getchaty_tokens_500', 'token_pack', '{"tr": "500 token", "en": "500 tokens", "de": "500 Token", "fr": "500 jetons", "es": "500 tokens", "it": "500 token", "pt": "500 tokens", "ja": "500トークン", "ko": "500 토큰", "zh": "500 个代币", "ru": "500 токенов", "hi": "500 टोकन"}', 500, NULL, NULL, 199.99, 'TRY', 4, 1),
('getchaty_tokens_1500', 'token_pack', '{"tr": "1500 token", "en": "1500 tokens", "de": "1500 Token", "fr": "1500 jetons", "es": "1500 tokens", "it": "1500 token", "pt": "1500 tokens", "ja": "1500トークン", "ko": "1500 토큰", "zh": "1500 个代币", "ru": "1500 токенов", "hi": "1500 टोकन"}', 1500, NULL, NULL, 499.99, 'TRY', 5, 1);
