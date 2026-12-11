-- profile modülü (blok 120): /me profili, sayaçlar, bildirim tercihleri, ilgi alanları.
CREATE TABLE user_profiles (
  user_id CHAR(36) PRIMARY KEY,
  avatar_media_id CHAR(36) NULL,
  pending_email VARCHAR(255) NULL,
  -- ilk okumada üretilir (base32, küçük harf)
  invite_code CHAR(8) NOT NULL,
  chat_count INT NOT NULL DEFAULT 0,
  image_count INT NOT NULL DEFAULT 0,
  assistant_count INT NOT NULL DEFAULT 0,
  notif_enabled TINYINT(1) NOT NULL DEFAULT 1,
  notif_reply_ready TINYINT(1) NOT NULL DEFAULT 1,
  notif_image_done TINYINT(1) NOT NULL DEFAULT 1,
  notif_low_tokens TINYINT(1) NOT NULL DEFAULT 1,
  notif_news_campaigns TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_user_profiles_invite (invite_code),
  CONSTRAINT fk_user_profiles_user_id FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_user_profiles_avatar_media_id FOREIGN KEY (avatar_media_id) REFERENCES media (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE user_interests (
  user_id CHAR(36) NOT NULL,
  interest VARCHAR(32) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, interest),
  CONSTRAINT fk_user_interests_user_id FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
