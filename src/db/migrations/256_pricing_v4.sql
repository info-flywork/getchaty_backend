-- Fiyatlandırma v4 (paywall): aylık 1999 TL + haftalık 600 TL, denemesiz.
-- Yıllık plan katalogda kalır, paywall'da gösterilmez.

UPDATE billing_products SET ref_price_value = 1999.00, trial_days = NULL, savings_percent = NULL, sort_order = 1, is_active = 1
WHERE id = 'getchaty_premium_monthly';
UPDATE billing_products SET ref_price_value = 600.00, trial_days = NULL, sort_order = 2, is_active = 1
WHERE id = 'getchaty_premium_weekly';
UPDATE billing_products SET sort_order = 3 WHERE id = 'getchaty_premium_yearly';
