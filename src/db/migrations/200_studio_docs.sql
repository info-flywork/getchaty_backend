-- studio_docs modülü (blok 200): web sayfasıyla sohbet için okunabilir sayfa metni.
CREATE TABLE web_pages (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  chat_id CHAR(36) NOT NULL,
  url VARCHAR(1000) NOT NULL,
  title VARCHAR(300) NOT NULL,
  word_count INT NOT NULL,
  -- okunabilir metin, ≤ 150 000 karakter
  content MEDIUMTEXT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  KEY ix_web_pages_user (user_id, created_at),
  KEY ix_web_pages_chat (chat_id),
  CONSTRAINT fk_web_pages_user_id FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_web_pages_chat_id FOREIGN KEY (chat_id) REFERENCES chats (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
