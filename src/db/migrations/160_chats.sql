-- chats modülü (blok 160): sohbetler (yumuşak silme; liste imleci updated_at + id; ngram tam metin araması).
CREATE TABLE chats (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  -- ilk kullanıcı mesajının ilk 60 karakteri (yapay zekâ çağrısı yok)
  title VARCHAR(120) NOT NULL,
  kind ENUM('standard','assistant','web','youtube','file','voice') NOT NULL DEFAULT 'standard',
  model_id VARCHAR(64) NOT NULL,
  assistant_id VARCHAR(36) NULL,
  project_id CHAR(36) NULL,
  -- web / YouTube kaynağı
  source_url VARCHAR(1000) NULL,
  last_message_preview VARCHAR(200) NULL,
  message_count INT NOT NULL DEFAULT 0,
  is_saved TINYINT(1) NOT NULL DEFAULT 0,
  -- { response_length, tone, font_size }
  settings JSON NULL,
  share_token CHAR(22) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  -- son mesaj zamanı (ON UPDATE yok; servis yazar)
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  deleted_at DATETIME(3) NULL,
  KEY ix_chats_user_list (user_id, deleted_at, updated_at),
  KEY ix_chats_project (project_id, deleted_at, updated_at),
  UNIQUE KEY uq_chats_share (share_token),
  FULLTEXT KEY ft_chats_text (title, last_message_preview) WITH PARSER ngram,
  CONSTRAINT fk_chats_user_id FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_chats_assistant_id FOREIGN KEY (assistant_id) REFERENCES assistants (id) ON DELETE SET NULL,
  CONSTRAINT fk_chats_project_id FOREIGN KEY (project_id) REFERENCES projects (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
