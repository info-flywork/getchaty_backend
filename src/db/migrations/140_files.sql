-- files modülü (blok 140): belge / ses dosyaları (görsel yüklemeler media tablosunda; adoptImage ile buraya bağlanır).
CREATE TABLE user_files (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  kind ENUM('image','pdf','word','excel','powerpoint','text','audio','video','other') NOT NULL,
  -- özgün dosya adı (yol ayıklanmış)
  name VARCHAR(200) NOT NULL,
  -- içerikten tespit edilen tür, uzantıya güvenilmez
  mime_type VARCHAR(120) NOT NULL,
  size_bytes INT NOT NULL,
  page_count INT NULL,
  duration_ms INT NULL,
  -- <MEDIA_PREFIX>/files/<yıl>/<ay>/<id>.<uzantı> (MEDIA_PREFIX'siz, storage ekler)
  path VARCHAR(255) NOT NULL,
  -- görselse
  thumb_media_id CHAR(36) NULL,
  -- en fazla 200 000 karakter; listede seçilmez
  extracted_text MEDIUMTEXT NULL,
  -- metin çıkarımı yükleme sırasında bitmediyse 0: ilk kullanımda tamamlanır
  text_done TINYINT(1) NOT NULL DEFAULT 1,
  source ENUM('upload','export','translation') NOT NULL DEFAULT 'upload',
  -- projects tablosu sonraki blokta oluşur → FK yok; proje silinince projects modülü NULL'lar
  project_id CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  KEY ix_user_files_user (user_id, created_at),
  KEY ix_user_files_project (project_id, created_at),
  CONSTRAINT fk_user_files_user_id FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_user_files_thumb_media_id FOREIGN KEY (thumb_media_id) REFERENCES media (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
