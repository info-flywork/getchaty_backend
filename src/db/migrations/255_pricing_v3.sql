-- Fiyatlandırma v3 (paywall): yıllık (3 gün ücretsiz deneme, ayda 600 token + 30 dk ses) + haftalık (denemesiz).
-- Aylık plan katalogda kalır (paywall'da gösterilmez), token paketleri ek satın alma.

UPDATE billing_products SET ref_price_value = 2999.99, token_amount = 600, trial_days = 3, savings_percent = 77, sort_order = 1, is_active = 1
WHERE id = 'getchaty_premium_yearly';
UPDATE billing_products SET ref_price_value = 249.99, trial_days = NULL, sort_order = 2 WHERE id = 'getchaty_premium_weekly';
UPDATE billing_products SET sort_order = 3 WHERE id = 'getchaty_premium_monthly';
UPDATE billing_products SET sort_order = 4 WHERE id = 'getchaty_tokens_100';
UPDATE billing_products SET sort_order = 5 WHERE id = 'getchaty_tokens_500';
UPDATE billing_products SET sort_order = 6 WHERE id = 'getchaty_tokens_1500';
