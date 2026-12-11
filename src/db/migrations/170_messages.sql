-- messages modülü (blok 170): sohbet mesajları.
CREATE TABLE chat_messages (
  id CHAR(36) PRIMARY KEY,
  chat_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  role ENUM('user','assistant') NOT NULL,
  content MEDIUMTEXT NOT NULL,
  model_id VARCHAR(64) NULL,
  -- üretim anındaki ad
  model_name VARCHAR(80) NULL,
  status ENUM('done','failed') NOT NULL DEFAULT 'done',
  feedback ENUM('none','liked','disliked') NOT NULL DEFAULT 'none',
  -- FileItem[] (≤ 5)
  attachments JSON NULL,
  web_search TINYINT(1) NOT NULL DEFAULT 0,
  -- web araması kaynağı (ilk kaynağın alan adı) / sayfa kaynağı
  source_label VARCHAR(200) NULL,
  -- istemcinin yerel kimliği (iyimser mesaj eşleme)
  client_id VARCHAR(64) NULL,
  -- yeniden üretim / dönüştürme kaynağı
  reply_to_id CHAR(36) NULL,
  token_cost INT NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  -- sohbet ekranı: WHERE chat_id ORDER BY created_at DESC, id DESC (InnoDB ikincil indeks sonuna id ekler)
  KEY ix_chat_messages_chat (chat_id, created_at),
  KEY ix_chat_messages_user (user_id, created_at),
  CONSTRAINT fk_chat_messages_chat_id FOREIGN KEY (chat_id) REFERENCES chats (id) ON DELETE CASCADE,
  CONSTRAINT fk_chat_messages_user_id FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
