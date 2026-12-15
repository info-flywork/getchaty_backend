-- Ücretsiz kullanıcı kotaları (BE: free tier). Her satır bir hak kullanımı; iş başarısız olursa ref_id ile silinir.
--   message (günlük 20) · photo (günlük 2) · image (günlük 1) · araç denemeleri (ömür boyu 1): compare, web_page, youtube,
--   file_analysis, file_translation, image_transform, mission
CREATE TABLE free_usage (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  kind VARCHAR(32) NOT NULL,
  -- mesaj / iş kimliği (iade için)
  ref_id VARCHAR(64) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_free_usage_kind (user_id, kind, created_at),
  KEY ix_free_usage_ref (user_id, ref_id),
  CONSTRAINT fk_free_usage_user_id FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
