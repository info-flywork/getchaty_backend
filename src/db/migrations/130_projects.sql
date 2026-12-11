-- projects modülü (blok 130): sohbet / görsel / dosya klasörleri. item_count satırda (COUNT(*) yok).
CREATE TABLE projects (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  name VARCHAR(80) NOT NULL,
  -- sohbet + medya + dosya (ekle / çıkar ile aynı transaction)
  item_count INT NOT NULL DEFAULT 0,
  share_token CHAR(22) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  deleted_at DATETIME(3) NULL,
  KEY ix_projects_user_list (user_id, deleted_at, updated_at),
  UNIQUE KEY uq_projects_share (share_token),
  FULLTEXT KEY ft_projects_name (name) WITH PARSER ngram,
  CONSTRAINT fk_projects_user_id FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
