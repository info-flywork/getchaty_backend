-- Yedek fiyatlar mağazadaki fiyatla aynı (₺1.999,99 / ₺599,99)
UPDATE billing_products SET ref_price_value = 1999.99 WHERE id = 'getchaty_premium_monthly';
UPDATE billing_products SET ref_price_value = 599.99 WHERE id = 'getchaty_premium_weekly';
