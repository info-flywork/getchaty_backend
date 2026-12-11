-- compare modülü (blok 180): model karşılaştırma. Liste ucu yok; erişim: kimlikle tek kayıt + cevaplar (comparison_id, position).
CREATE TABLE comparisons (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  -- soru bir sohbetten geldiyse (ya da "sohbete devam" ile açılan sohbet)
  chat_id CHAR(36) NULL,
  question TEXT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_comparisons_user (user_id, created_at),
  KEY ix_comparisons_chat (chat_id),
  CONSTRAINT fk_comparisons_user_id FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_comparisons_chat_id FOREIGN KEY (chat_id) REFERENCES chats (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE comparison_answers (
  comparison_id CHAR(36) NOT NULL,
  model_id VARCHAR(64) NOT NULL,
  model_name VARCHAR(80) NOT NULL,
  content MEDIUMTEXT NOT NULL,
  latency_ms INT NOT NULL,
  is_selected TINYINT(1) NOT NULL DEFAULT 0,
  feedback ENUM('none','liked','disliked') NOT NULL DEFAULT 'none',
  position TINYINT NOT NULL,
  PRIMARY KEY (comparison_id, model_id),
  KEY ix_comparison_answers_pos (comparison_id, position),
  CONSTRAINT fk_comparison_answers_comparison_id FOREIGN KEY (comparison_id) REFERENCES comparisons (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
