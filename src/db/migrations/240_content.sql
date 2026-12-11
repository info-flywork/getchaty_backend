-- content modülü (blok 240). Üretildi: tools/backend_stub.py — tasarımdaki tablolar; TODO(f2f) olan yerleri tamamla.
CREATE TABLE faq_items (
  id VARCHAR(40) PRIMARY KEY,
  -- {locale: {question, answer}}
  i18n JSON NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE flywork_apps (
  id VARCHAR(40) PRIMARY KEY,
  name VARCHAR(60) NOT NULL,
  -- {locale: {tagline}}
  i18n JSON NOT NULL,
  icon_url VARCHAR(512) NOT NULL,
  store_url_ios VARCHAR(512) NOT NULL,
  store_url_android VARCHAR(512) NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE release_notes (
  version VARCHAR(16) PRIMARY KEY,
  released_at DATETIME(3) NOT NULL,
  -- {locale: [{title, body, icon_key}]}
  i18n JSON NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  KEY ix_release_notes_1 (released_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE voices (
  id VARCHAR(32) PRIMARY KEY,
  name VARCHAR(40) NOT NULL,
  -- {locale: {description}}
  i18n JSON NOT NULL,
  gender ENUM('female','male','neutral') NULL,
  preview_url VARCHAR(512) NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE feedback (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  -- bug|idea|other|rating_<1-5> (istemcinin gönderdiği)
  kind VARCHAR(24) NOT NULL,
  text VARCHAR(4000) NOT NULL,
  screenshot_media_id CHAR(36) NULL,
  app_locale VARCHAR(10) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  KEY ix_feedback_1 (user_id, created_at),
  KEY ix_feedback_2 (created_at),
  CONSTRAINT fk_feedback_user_id FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_feedback_screenshot_media_id FOREIGN KEY (screenshot_media_id) REFERENCES media (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
