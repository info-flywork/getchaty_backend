-- İçerik güvenliği (App Store 1.2): engellenen üretim denemeleri, kullanıcı raporları, üretim askıya alma

CREATE TABLE moderation_events (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  stage VARCHAR(16) NOT NULL,          -- prompt | input_image | output
  tool VARCHAR(32) NOT NULL,
  source VARCHAR(16) NOT NULL,         -- blocklist | classifier
  category VARCHAR(40) NOT NULL,
  excerpt VARCHAR(300) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_modev_user_time (user_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE content_reports (
  id CHAR(36) NOT NULL PRIMARY KEY,
  reporter_id CHAR(36) NULL,           -- herkese açık paylaşım sayfasından gelen raporda NULL
  target_type VARCHAR(16) NOT NULL,    -- media | message | share
  target_id VARCHAR(64) NOT NULL,
  reason VARCHAR(32) NOT NULL,
  note VARCHAR(1000) NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'open',   -- open | actioned | dismissed
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_reports_status (status, created_at),
  KEY ix_reports_target (target_type, target_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE generation_suspensions (
  user_id CHAR(36) NOT NULL PRIMARY KEY,
  until_at DATETIME(3) NOT NULL,
  reason VARCHAR(64) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
