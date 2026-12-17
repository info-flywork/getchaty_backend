-- Bildirimler ekranı: bitmiş stüdyo işleri listelenir; bu andan sonra biten işler "okunmamış".
ALTER TABLE users ADD COLUMN inbox_seen_at DATETIME(3) NULL;
