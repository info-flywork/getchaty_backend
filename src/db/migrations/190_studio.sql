-- studio modülü (blok 190): AI Studio üretilen medya (görsel / video).
CREATE TABLE generated_media (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  kind ENUM('image','video') NOT NULL,
  tool ENUM('image_generator','video_generator','image_transformer') NOT NULL,
  prompt VARCHAR(2000) NOT NULL,
  -- photoreal|anime|3d|cartoon|pixel|sketch; style_label user.locale ile üretilir
  style_key VARCHAR(32) NULL,
  aspect_ratio VARCHAR(8) NOT NULL DEFAULT '1:1',
  token_cost INT NOT NULL,
  -- görsel: 1080 WebP; video: MP4
  path_full VARCHAR(255) NOT NULL,
  -- 320 WebP (video: ilk kare / başlangıç görseli)
  path_thumb VARCHAR(255) NOT NULL,
  variation_paths JSON NULL,
  duration_sec INT NULL,
  source_media_id CHAR(36) NULL,
  is_saved TINYINT(1) NOT NULL DEFAULT 0,
  project_id CHAR(36) NULL,
  task_id CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  deleted_at DATETIME(3) NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  KEY ix_generated_media_user (user_id, deleted_at, created_at),
  KEY ix_generated_media_project (project_id, deleted_at, created_at),
  KEY ix_generated_media_task (task_id),
  FULLTEXT KEY ft_generated_media_prompt (prompt) WITH PARSER ngram,
  CONSTRAINT fk_generated_media_user_id FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_generated_media_source_media_id FOREIGN KEY (source_media_id) REFERENCES media (id) ON DELETE SET NULL,
  CONSTRAINT fk_generated_media_project_id FOREIGN KEY (project_id) REFERENCES projects (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
