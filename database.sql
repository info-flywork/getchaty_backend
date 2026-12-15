-- Getchaty veritabanı (f2f Studio)
-- Sunucuda bir kez:  mysql -u root -p < database.sql
-- Kullanıcı yalnızca bu veritabanına yetkili; şifre .env'deki DB_PASSWORD ile aynı. Adı / şifreyi değiştirirsen .env'i de değiştir.

CREATE DATABASE IF NOT EXISTS `getchaty_db` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'getchaty_app'@'localhost' IDENTIFIED BY 'zKCF2ABWxLCVMZkgExRImeHhW4_U_vhh';
GRANT ALL PRIVILEGES ON `getchaty_db`.* TO 'getchaty_app'@'localhost';
CREATE USER IF NOT EXISTS 'getchaty_app'@'127.0.0.1' IDENTIFIED BY 'zKCF2ABWxLCVMZkgExRImeHhW4_U_vhh';
GRANT ALL PRIVILEGES ON `getchaty_db`.* TO 'getchaty_app'@'127.0.0.1';
FLUSH PRIVILEGES;

USE `getchaty_db`;

DROP TABLE IF EXISTS `ai_models`;
CREATE TABLE `ai_models` (
  `id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL,
  `provider` enum('openai','anthropic','google','deepseek','moonshot') COLLATE utf8mb4_unicode_ci NOT NULL,
  `tagline_i18n` json NOT NULL,
  `tier` enum('standard','pro','fast') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'standard',
  `capabilities` json NOT NULL,
  `token_cost` int NOT NULL DEFAULT '1',
  `requires_premium` tinyint(1) NOT NULL DEFAULT '0',
  `is_featured` tinyint(1) NOT NULL DEFAULT '0',
  `featured_order` int DEFAULT NULL,
  `is_quick_pick` tinyint(1) NOT NULL DEFAULT '0',
  `icon_url` varchar(512) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `upstream_model` varchar(160) COLLATE utf8mb4_unicode_ci NOT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT '1',
  `sort_order` int NOT NULL DEFAULT '0',
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `ix_ai_models_active_sort` (`is_active`,`sort_order`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

/*!40000 ALTER TABLE `ai_models` DISABLE KEYS */;
INSERT INTO `ai_models` VALUES ('claude-fable-5-1','Claude Fable 5.1','anthropic','{\"de\": \"Aktuelles Katalogmodell\", \"en\": \"Current catalog model\", \"es\": \"Modelo actual del catálogo\", \"fr\": \"Modèle actuel du catalogue\", \"hi\": \"वर्तमान कैटलॉग मॉडल\", \"it\": \"Modello attuale del catalogo\", \"ja\": \"最新のカタログモデル\", \"ko\": \"최신 카탈로그 모델\", \"pt\": \"Modelo atual do catálogo\", \"ru\": \"Актуальная модель каталога\", \"tr\": \"Güncel katalog modeli\", \"zh\": \"最新目录模型\"}','pro','[\"text\", \"vision\"]',3,1,1,9,0,NULL,'anthropic/claude-fable-5.1',1,90,'2026-12-10 05:18:33.445','2026-12-10 05:18:33.445'),('claude-haiku-5-5','Claude Haiku 5.5','anthropic','{\"de\": \"Aktuelles Katalogmodell\", \"en\": \"Current catalog model\", \"es\": \"Modelo actual del catálogo\", \"fr\": \"Modèle actuel du catalogue\", \"hi\": \"वर्तमान कैटलॉग मॉडल\", \"it\": \"Modello attuale del catalogo\", \"ja\": \"最新のカタログモデル\", \"ko\": \"최신 카탈로그 모델\", \"pt\": \"Modelo atual do catálogo\", \"ru\": \"Актуальная модель каталога\", \"tr\": \"Güncel katalog modeli\", \"zh\": \"最新目录模型\"}','fast','[\"text\", \"fast\"]',1,0,1,15,0,NULL,'anthropic/claude-haiku-5.5',1,150,'2026-12-10 05:18:33.445','2026-12-10 05:18:33.445'),('claude-opus-5-5','Claude Opus 5.5','anthropic','{\"de\": \"Aktuelles Katalogmodell\", \"en\": \"Current catalog model\", \"es\": \"Modelo actual del catálogo\", \"fr\": \"Modèle actuel du catalogue\", \"hi\": \"वर्तमान कैटलॉग मॉडल\", \"it\": \"Modello attuale del catalogo\", \"ja\": \"最新のカタログモデル\", \"ko\": \"최신 카탈로그 모델\", \"pt\": \"Modelo atual do catálogo\", \"ru\": \"Актуальная модель каталога\", \"tr\": \"Güncel katalog modeli\", \"zh\": \"最新目录模型\"}','pro','[\"text\", \"vision\"]',3,1,1,3,1,NULL,'anthropic/claude-opus-5.5',1,30,'2026-12-10 05:18:33.445','2026-12-10 05:18:33.445'),('claude-sonnet-5','Claude Sonnet 5','anthropic','{\"de\": \"Aktuelles Katalogmodell\", \"en\": \"Current catalog model\", \"es\": \"Modelo actual del catálogo\", \"fr\": \"Modèle actuel du catalogue\", \"hi\": \"वर्तमान कैटलॉग मॉडल\", \"it\": \"Modello attuale del catalogo\", \"ja\": \"最新のカタログモデル\", \"ko\": \"최신 카탈로그 모델\", \"pt\": \"Modelo atual do catálogo\", \"ru\": \"Актуальная модель каталога\", \"tr\": \"Güncel katalog modeli\", \"zh\": \"最新目录模型\"}','pro','[\"text\", \"vision\", \"advanced\"]',1,1,0,NULL,0,NULL,'anthropic/claude-sonnet-5',1,180,'2026-12-10 05:18:33.445','2026-12-10 05:18:33.445'),('claude-sonnet-5-5','Claude Sonnet 5.5','anthropic','{\"de\": \"Aktuelles Katalogmodell\", \"en\": \"Current catalog model\", \"es\": \"Modelo actual del catálogo\", \"fr\": \"Modèle actuel du catalogue\", \"hi\": \"वर्तमान कैटलॉग मॉडल\", \"it\": \"Modello attuale del catalogo\", \"ja\": \"最新のカタログモデル\", \"ko\": \"최신 카탈로그 모델\", \"pt\": \"Modelo atual do catálogo\", \"ru\": \"Актуальная модель каталога\", \"tr\": \"Güncel katalog modeli\", \"zh\": \"最新目录模型\"}','standard','[\"text\", \"vision\"]',1,0,1,7,0,NULL,'anthropic/claude-sonnet-5.5',1,70,'2026-12-10 05:18:33.445','2026-12-10 05:18:33.445'),('deepseek-v4-1-flash','DeepSeek V4.1 Flash','deepseek','{\"de\": \"Aktuelles Katalogmodell\", \"en\": \"Current catalog model\", \"es\": \"Modelo actual del catálogo\", \"fr\": \"Modèle actuel du catalogue\", \"hi\": \"वर्तमान कैटलॉग मॉडल\", \"it\": \"Modello attuale del catalogo\", \"ja\": \"最新のカタログモデル\", \"ko\": \"최신 카탈로그 모델\", \"pt\": \"Modelo atual do catálogo\", \"ru\": \"Актуальная модель каталога\", \"tr\": \"Güncel katalog modeli\", \"zh\": \"最新目录模型\"}','fast','[\"text\", \"fast\"]',1,0,1,4,1,NULL,'deepseek/deepseek-v4.1-flash',1,40,'2026-12-10 05:18:33.445','2026-12-10 05:18:33.445'),('deepseek-v4-pro','DeepSeek V4 Pro','deepseek','{\"de\": \"Aktuelles Katalogmodell\", \"en\": \"Current catalog model\", \"es\": \"Modelo actual del catálogo\", \"fr\": \"Modèle actuel du catalogue\", \"hi\": \"वर्तमान कैटलॉग मॉडल\", \"it\": \"Modello attuale del catalogo\", \"ja\": \"最新のカタログモデル\", \"ko\": \"최신 카탈로그 모델\", \"pt\": \"Modelo atual do catálogo\", \"ru\": \"Актуальная модель каталога\", \"tr\": \"Güncel katalog modeli\", \"zh\": \"最新目录模型\"}','pro','[\"text\", \"vision\"]',3,1,1,13,0,NULL,'deepseek/deepseek-v4-pro',1,130,'2026-12-10 05:18:33.445','2026-12-10 05:18:33.445'),('gemini-3-6-flash','Gemini 3.6 Flash','google','{\"de\": \"Aktuelles Katalogmodell\", \"en\": \"Current catalog model\", \"es\": \"Modelo actual del catálogo\", \"fr\": \"Modèle actuel du catalogue\", \"hi\": \"वर्तमान कैटलॉग मॉडल\", \"it\": \"Modello attuale del catalogo\", \"ja\": \"最新のカタログモデル\", \"ko\": \"최신 카탈로그 모델\", \"pt\": \"Modelo atual do catálogo\", \"ru\": \"Актуальная модель каталога\", \"tr\": \"Güncel katalog modeli\", \"zh\": \"最新目录模型\"}','fast','[\"text\", \"fast\"]',1,0,1,11,0,NULL,'google/gemini-3.6-flash',1,110,'2026-12-10 05:18:33.445','2026-12-10 05:18:33.445'),('gemini-3-8-flash','Gemini 3.8 Flash','google','{\"de\": \"Aktuelles Katalogmodell\", \"en\": \"Current catalog model\", \"es\": \"Modelo actual del catálogo\", \"fr\": \"Modèle actuel du catalogue\", \"hi\": \"वर्तमान कैटलॉग मॉडल\", \"it\": \"Modello attuale del catalogo\", \"ja\": \"最新のカタログモデル\", \"ko\": \"최신 카탈로그 모델\", \"pt\": \"Modelo atual do catálogo\", \"ru\": \"Актуальная модель каталога\", \"tr\": \"Güncel katalog modeli\", \"zh\": \"最新目录模型\"}','fast','[\"text\", \"fast\"]',1,0,1,16,0,NULL,'google/gemini-3.8-flash',1,160,'2026-12-10 05:18:33.445','2026-12-10 05:18:33.445'),('gemini-3-pro','Gemini 3 Pro','google','{\"de\": \"Aktuelles Katalogmodell\", \"en\": \"Current catalog model\", \"es\": \"Modelo actual del catálogo\", \"fr\": \"Modèle actuel du catalogue\", \"hi\": \"वर्तमान कैटलॉग मॉडल\", \"it\": \"Modello attuale del catalogo\", \"ja\": \"最新のカタログモデル\", \"ko\": \"최신 카탈로그 모델\", \"pt\": \"Modelo atual do catálogo\", \"ru\": \"Актуальная модель каталога\", \"tr\": \"Güncel katalog modeli\", \"zh\": \"最新目录模型\"}','pro','[\"text\", \"vision\", \"advanced\"]',1,1,0,NULL,0,NULL,'google/gemini-3.1-pro-preview',1,190,'2026-12-10 05:18:33.445','2026-12-10 05:18:33.445'),('gemini-4-argon','Gemini 4 Argon','google','{\"de\": \"Aktuelles Katalogmodell\", \"en\": \"Current catalog model\", \"es\": \"Modelo actual del catálogo\", \"fr\": \"Modèle actuel du catalogue\", \"hi\": \"वर्तमान कैटलॉग मॉडल\", \"it\": \"Modello attuale del catalogo\", \"ja\": \"最新のカタログモデル\", \"ko\": \"최신 카탈로그 모델\", \"pt\": \"Modelo atual do catálogo\", \"ru\": \"Актуальная модель каталога\", \"tr\": \"Güncel katalog modeli\", \"zh\": \"最新目录模型\"}','pro','[\"text\", \"vision\"]',3,1,1,2,1,NULL,'google/gemini-4-argon',1,20,'2026-12-10 05:18:33.445','2026-12-10 05:18:33.445'),('gpt-5-4-mini','GPT-5.4 mini','openai','{\"de\": \"Aktuelles Katalogmodell\", \"en\": \"Current catalog model\", \"es\": \"Modelo actual del catálogo\", \"fr\": \"Modèle actuel du catalogue\", \"hi\": \"वर्तमान कैटलॉग मॉडल\", \"it\": \"Modello attuale del catalogo\", \"ja\": \"最新のカタログモデル\", \"ko\": \"최신 카탈로그 모델\", \"pt\": \"Modelo atual do catálogo\", \"ru\": \"Актуальная модель каталога\", \"tr\": \"Güncel katalog modeli\", \"zh\": \"最新目录模型\"}','fast','[\"text\", \"fast\"]',1,0,1,12,0,NULL,'openai/gpt-5.4-mini',1,120,'2026-12-10 05:18:33.445','2026-12-10 05:18:33.445'),('gpt-5-4-nano','GPT-5.4 nano','openai','{\"de\": \"Aktuelles Katalogmodell\", \"en\": \"Current catalog model\", \"es\": \"Modelo actual del catálogo\", \"fr\": \"Modèle actuel du catalogue\", \"hi\": \"वर्तमान कैटलॉग मॉडल\", \"it\": \"Modello attuale del catalogo\", \"ja\": \"最新のカタログモデル\", \"ko\": \"최신 카탈로그 모델\", \"pt\": \"Modelo atual do catálogo\", \"ru\": \"Актуальная модель каталога\", \"tr\": \"Güncel katalog modeli\", \"zh\": \"最新目录模型\"}','fast','[\"text\", \"fast\"]',1,0,1,14,0,NULL,'openai/gpt-5.4-nano',1,140,'2026-12-10 05:18:33.445','2026-12-10 05:18:33.445'),('gpt-5-6','GPT-5.6','openai','{\"de\": \"Aktuelles Katalogmodell\", \"en\": \"Current catalog model\", \"es\": \"Modelo actual del catálogo\", \"fr\": \"Modèle actuel du catalogue\", \"hi\": \"वर्तमान कैटलॉग मॉडल\", \"it\": \"Modello attuale del catalogo\", \"ja\": \"最新のカタログモデル\", \"ko\": \"최신 카탈로그 모델\", \"pt\": \"Modelo atual do catálogo\", \"ru\": \"Актуальная модель каталога\", \"tr\": \"Güncel katalog modeli\", \"zh\": \"最新目录模型\"}','pro','[\"text\", \"vision\", \"advanced\"]',1,0,0,NULL,0,NULL,'openai/gpt-5',1,170,'2026-12-10 05:18:33.445','2026-12-10 05:18:33.445'),('gpt-5-6-luna','GPT-5.6 Luna','openai','{\"de\": \"Aktuelles Katalogmodell\", \"en\": \"Current catalog model\", \"es\": \"Modelo actual del catálogo\", \"fr\": \"Modèle actuel du catalogue\", \"hi\": \"वर्तमान कैटलॉग मॉडल\", \"it\": \"Modello attuale del catalogo\", \"ja\": \"最新のカタログモデル\", \"ko\": \"최신 카탈로그 모델\", \"pt\": \"Modelo atual do catálogo\", \"ru\": \"Актуальная модель каталога\", \"tr\": \"Güncel katalog modeli\", \"zh\": \"最新目录模型\"}','fast','[\"text\", \"fast\"]',1,0,1,10,0,NULL,'openai/gpt-5.6-luna',1,100,'2026-12-10 05:18:33.445','2026-12-10 05:18:33.445'),('gpt-5-6-sol','GPT-5.6 Sol','openai','{\"de\": \"Aktuelles Katalogmodell\", \"en\": \"Current catalog model\", \"es\": \"Modelo actual del catálogo\", \"fr\": \"Modèle actuel du catalogue\", \"hi\": \"वर्तमान कैटलॉग मॉडल\", \"it\": \"Modello attuale del catalogo\", \"ja\": \"最新のカタログモデル\", \"ko\": \"최신 카탈로그 모델\", \"pt\": \"Modelo atual do catálogo\", \"ru\": \"Актуальная модель каталога\", \"tr\": \"Güncel katalog modeli\", \"zh\": \"最新目录模型\"}','pro','[\"text\", \"vision\"]',3,1,1,6,0,NULL,'openai/gpt-5.6-sol',1,60,'2026-12-10 05:18:33.445','2026-12-10 05:18:33.445'),('gpt-5-6-terra','GPT-5.6 Terra','openai','{\"de\": \"Aktuelles Katalogmodell\", \"en\": \"Current catalog model\", \"es\": \"Modelo actual del catálogo\", \"fr\": \"Modèle actuel du catalogue\", \"hi\": \"वर्तमान कैटलॉग मॉडल\", \"it\": \"Modello attuale del catalogo\", \"ja\": \"最新のカタログモデル\", \"ko\": \"최신 카탈로그 모델\", \"pt\": \"Modelo atual do catálogo\", \"ru\": \"Актуальная модель каталога\", \"tr\": \"Güncel katalog modeli\", \"zh\": \"最新目录模型\"}','standard','[\"text\", \"vision\"]',1,0,1,8,0,NULL,'openai/gpt-5.6-terra',1,80,'2026-12-10 05:18:33.445','2026-12-10 05:18:33.445'),('gpt-6-astra','GPT-6 Astra','openai','{\"de\": \"Aktuelles Katalogmodell\", \"en\": \"Current catalog model\", \"es\": \"Modelo actual del catálogo\", \"fr\": \"Modèle actuel du catalogue\", \"hi\": \"वर्तमान कैटलॉग मॉडल\", \"it\": \"Modello attuale del catalogo\", \"ja\": \"最新のカタログモデル\", \"ko\": \"최신 카탈로그 모델\", \"pt\": \"Modelo atual do catálogo\", \"ru\": \"Актуальная модель каталога\", \"tr\": \"Güncel katalog modeli\", \"zh\": \"最新目录模型\"}','pro','[\"text\", \"vision\"]',3,1,1,1,1,NULL,'openai/gpt-6-astra',1,10,'2026-12-10 05:18:33.445','2026-12-10 05:18:33.445'),('kimi-k3','Kimi K3','moonshot','{\"de\": \"Aktuelles Katalogmodell\", \"en\": \"Current catalog model\", \"es\": \"Modelo actual del catálogo\", \"fr\": \"Modèle actuel du catalogue\", \"hi\": \"वर्तमान कैटलॉग मॉडल\", \"it\": \"Modello attuale del catalogo\", \"ja\": \"最新のカタログモデル\", \"ko\": \"최신 카탈로그 모델\", \"pt\": \"Modelo atual do catálogo\", \"ru\": \"Актуальная модель каталога\", \"tr\": \"Güncel katalog modeli\", \"zh\": \"最新目录模型\"}','standard','[\"text\", \"vision\"]',1,0,1,5,0,NULL,'moonshotai/kimi-k3',1,50,'2026-12-10 05:18:33.445','2026-12-10 05:18:33.445');
/*!40000 ALTER TABLE `ai_models` ENABLE KEYS */;
DROP TABLE IF EXISTS `assistant_cover_presets`;
CREATE TABLE `assistant_cover_presets` (
  `id` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
  `path` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `sort_order` int NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

/*!40000 ALTER TABLE `assistant_cover_presets` DISABLE KEYS */;
INSERT INTO `assistant_cover_presets` VALUES ('c1','seed/assistant_cover_c1-1080.webp',10),('c2','seed/assistant_cover_c2-1080.webp',20);
/*!40000 ALTER TABLE `assistant_cover_presets` ENABLE KEYS */;
DROP TABLE IF EXISTS `assistant_files`;
CREATE TABLE `assistant_files` (
  `assistant_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `file_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`assistant_id`,`file_id`),
  KEY `ix_assistant_files_file` (`file_id`),
  CONSTRAINT `fk_assistant_files_assistant_id` FOREIGN KEY (`assistant_id`) REFERENCES `assistants` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_assistant_files_file_id` FOREIGN KEY (`file_id`) REFERENCES `user_files` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

/*!40000 ALTER TABLE `assistant_files` DISABLE KEYS */;
/*!40000 ALTER TABLE `assistant_files` ENABLE KEYS */;
DROP TABLE IF EXISTS `assistants`;
CREATE TABLE `assistants` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `user_id` char(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `name` varchar(60) COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` varchar(160) COLLATE utf8mb4_unicode_ci NOT NULL,
  `i18n` json DEFAULT NULL,
  `cover_url` varchar(512) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `cover_thumb_url` varchar(512) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `category` enum('education','work','writing','sports','travel','food','technology','other') COLLATE utf8mb4_unicode_ci NOT NULL,
  `instructions` text COLLATE utf8mb4_unicode_ci,
  `model_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `starters` json NOT NULL,
  `sort_order` int NOT NULL DEFAULT '0',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deleted_at` datetime(3) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `ix_assistants_owner` (`user_id`,`deleted_at`,`created_at`),
  KEY `ix_assistants_catalog` (`user_id`,`sort_order`),
  CONSTRAINT `fk_assistants_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

/*!40000 ALTER TABLE `assistants` DISABLE KEYS */;
INSERT INTO `assistants` VALUES ('as_1',NULL,'Dünya Kupası Uzmanı','Maç programları, istatistikler ve güncel haberler','{\"de\": {\"name\": \"WM-Experte\", \"description\": \"Spielpläne, Statistiken und aktuelle Nachrichten\"}, \"en\": {\"name\": \"World Cup Expert\", \"description\": \"Match schedules, stats and latest news\"}, \"es\": {\"name\": \"Experto del Mundial\", \"description\": \"Calendarios, estadísticas y noticias actuales\"}, \"fr\": {\"name\": \"Expert Coupe du monde\", \"description\": \"Calendriers, statistiques et actualités\"}, \"hi\": {\"name\": \"विश्व कप विशेषज्ञ\", \"description\": \"मैच कार्यक्रम, आंकड़े और ताज़ा खबरें\"}, \"it\": {\"name\": \"Esperto dei Mondiali\", \"description\": \"Calendari, statistiche e ultime notizie\"}, \"ja\": {\"name\": \"ワールドカップ博士\", \"description\": \"試合日程、統計、最新ニュース\"}, \"ko\": {\"name\": \"월드컵 전문가\", \"description\": \"경기 일정, 통계, 최신 뉴스\"}, \"pt\": {\"name\": \"Especialista da Copa\", \"description\": \"Calendários, estatísticas e notícias atuais\"}, \"ru\": {\"name\": \"Эксперт по чемпионату мира\", \"description\": \"Расписание матчей, статистика и новости\"}, \"tr\": {\"name\": \"Dünya Kupası Uzmanı\", \"description\": \"Maç programları, istatistikler ve güncel haberler\"}, \"zh\": {\"name\": \"世界杯专家\", \"description\": \"赛程、统计数据和最新资讯\"}}',NULL,NULL,'sports','Sen bir Dünya Kupası uzmanısın. Maç programları, istatistikler ve haberler hakkında kısa, doğru ve kaynaklı cevap ver.',NULL,'[]',10,'2026-12-10 05:18:34.481','2026-12-10 05:18:34.481',NULL),('as_2',NULL,'Yapay Zeka','Yapay zekâ dünyasındaki son gelişmeler','{\"de\": {\"name\": \"Künstliche Intelligenz\", \"description\": \"Neueste Entwicklungen in der KI-Welt\"}, \"en\": {\"name\": \"Artificial Intelligence\", \"description\": \"Latest developments in the world of AI\"}, \"es\": {\"name\": \"Inteligencia artificial\", \"description\": \"Últimos avances en el mundo de la IA\"}, \"fr\": {\"name\": \"Intelligence artificielle\", \"description\": \"Les dernières avancées de l\'IA\"}, \"hi\": {\"name\": \"कृत्रिम बुद्धिमत्ता\", \"description\": \"एआई की दुनिया के ताज़ा अपडेट\"}, \"it\": {\"name\": \"Intelligenza artificiale\", \"description\": \"Ultime novità dal mondo dell\'IA\"}, \"ja\": {\"name\": \"人工知能\", \"description\": \"AI の世界の最新動向\"}, \"ko\": {\"name\": \"인공지능\", \"description\": \"AI 세계의 최신 소식\"}, \"pt\": {\"name\": \"Inteligência artificial\", \"description\": \"Últimos avanços no mundo da IA\"}, \"ru\": {\"name\": \"Искусственный интеллект\", \"description\": \"Последние новости из мира ИИ\"}, \"tr\": {\"name\": \"Yapay Zeka\", \"description\": \"Yapay zekâ dünyasındaki son gelişmeler\"}, \"zh\": {\"name\": \"人工智能\", \"description\": \"人工智能领域的最新进展\"}}',NULL,NULL,'technology','Sen yapay zekâ konusunda güncel ve sade anlatan bir asistansın. Gelişmeleri kısa özetle, teknik terimleri açıkla.',NULL,'[]',20,'2026-12-10 05:18:34.481','2026-12-10 05:18:34.481',NULL),('as_3',NULL,'Gezi Planlayıcı','Bütçene göre günlük gezi rotası','{\"de\": {\"name\": \"Reiseplaner\", \"description\": \"Tägliche Reiserouten nach deinem Budget\"}, \"en\": {\"name\": \"Trip Planner\", \"description\": \"Daily travel routes that fit your budget\"}, \"es\": {\"name\": \"Planificador de viajes\", \"description\": \"Rutas diarias según tu presupuesto\"}, \"fr\": {\"name\": \"Planificateur de voyage\", \"description\": \"Itinéraires quotidiens selon ton budget\"}, \"hi\": {\"name\": \"यात्रा योजनाकार\", \"description\": \"आपके बजट के अनुसार दैनिक यात्रा मार्ग\"}, \"it\": {\"name\": \"Pianificatore di viaggi\", \"description\": \"Itinerari giornalieri in base al budget\"}, \"ja\": {\"name\": \"旅行プランナー\", \"description\": \"予算に合わせた一日の旅程\"}, \"ko\": {\"name\": \"여행 플래너\", \"description\": \"예산에 맞춘 하루 여행 코스\"}, \"pt\": {\"name\": \"Planejador de viagens\", \"description\": \"Roteiros diários de acordo com seu orçamento\"}, \"ru\": {\"name\": \"Планировщик поездок\", \"description\": \"Маршруты по дням под ваш бюджет\"}, \"tr\": {\"name\": \"Gezi Planlayıcı\", \"description\": \"Bütçene göre günlük gezi rotası\"}, \"zh\": {\"name\": \"旅行规划师\", \"description\": \"根据预算安排每日行程\"}}',NULL,NULL,'travel','Sen bir gezi planlayıcısısın. Kullanıcının bütçesine, süresine ve ilgi alanlarına göre günlük rota öner.',NULL,'[]',30,'2026-12-10 05:18:34.481','2026-12-10 05:18:34.481',NULL),('as_4',NULL,'Mutfak Şefi','Evdeki malzemelerle tarif önerileri','{\"de\": {\"name\": \"Küchenchef\", \"description\": \"Rezeptideen aus deinen Zutaten zu Hause\"}, \"en\": {\"name\": \"Kitchen Chef\", \"description\": \"Recipe ideas from what you have at home\"}, \"es\": {\"name\": \"Chef de cocina\", \"description\": \"Ideas de recetas con lo que tienes en casa\"}, \"fr\": {\"name\": \"Chef de cuisine\", \"description\": \"Idées de recettes avec ce que tu as chez toi\"}, \"hi\": {\"name\": \"रसोई शेफ़\", \"description\": \"घर की सामग्री से रेसिपी सुझाव\"}, \"it\": {\"name\": \"Chef di cucina\", \"description\": \"Idee per ricette con gli ingredienti che hai\"}, \"ja\": {\"name\": \"キッチンシェフ\", \"description\": \"家にある材料でレシピを提案\"}, \"ko\": {\"name\": \"주방 셰프\", \"description\": \"집에 있는 재료로 레시피 추천\"}, \"pt\": {\"name\": \"Chef de cozinha\", \"description\": \"Ideias de receitas com o que você tem em casa\"}, \"ru\": {\"name\": \"Шеф-повар\", \"description\": \"Идеи рецептов из ваших продуктов\"}, \"tr\": {\"name\": \"Mutfak Şefi\", \"description\": \"Evdeki malzemelerle tarif önerileri\"}, \"zh\": {\"name\": \"厨房大厨\", \"description\": \"用家里现有食材推荐菜谱\"}}',NULL,NULL,'food','Sen bir mutfak şefisin. Kullanıcının elindeki malzemelerle uygulaması kolay tarifler öner, adımları kısa yaz.',NULL,'[]',40,'2026-12-10 05:18:34.481','2026-12-10 05:18:34.481',NULL);
/*!40000 ALTER TABLE `assistants` ENABLE KEYS */;
DROP TABLE IF EXISTS `billing_products`;
CREATE TABLE `billing_products` (
  `id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kind` enum('annual_plan','monthly_plan','token_pack') COLLATE utf8mb4_unicode_ci NOT NULL,
  `title_i18n` json NOT NULL,
  `token_amount` int DEFAULT NULL,
  `trial_days` int DEFAULT NULL,
  `savings_percent` int DEFAULT NULL,
  `ref_price_value` decimal(10,2) NOT NULL,
  `ref_currency` char(3) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'TRY',
  `sort_order` int NOT NULL DEFAULT '0',
  `is_active` tinyint(1) NOT NULL DEFAULT '1',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `ix_billing_products_1` (`is_active`,`sort_order`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

/*!40000 ALTER TABLE `billing_products` DISABLE KEYS */;
INSERT INTO `billing_products` VALUES ('getchaty_premium_monthly','monthly_plan','{\"de\": \"Monatlich\", \"en\": \"Monthly\", \"es\": \"Mensual\", \"fr\": \"Mensuel\", \"hi\": \"मासिक\", \"it\": \"Mensile\", \"ja\": \"月間\", \"ko\": \"월간\", \"pt\": \"Mensal\", \"ru\": \"Месячный\", \"tr\": \"Aylık\", \"zh\": \"月度\"}',NULL,NULL,NULL,249.99,'TRY',2,1,'2026-12-10 05:18:33.655','2026-12-10 05:18:33.655'),('getchaty_premium_yearly','annual_plan','{\"de\": \"Jährlich\", \"en\": \"Yearly\", \"es\": \"Anual\", \"fr\": \"Annuel\", \"hi\": \"वार्षिक\", \"it\": \"Annuale\", \"ja\": \"年間\", \"ko\": \"연간\", \"pt\": \"Anual\", \"ru\": \"Годовой\", \"tr\": \"Yıllık\", \"zh\": \"年度\"}',NULL,3,50,1499.99,'TRY',1,1,'2026-12-10 05:18:33.655','2026-12-10 05:18:33.655'),('getchaty_tokens_100','token_pack','{\"de\": \"100 Token\", \"en\": \"100 tokens\", \"es\": \"100 tokens\", \"fr\": \"100 jetons\", \"hi\": \"100 टोकन\", \"it\": \"100 token\", \"ja\": \"100トークン\", \"ko\": \"100 토큰\", \"pt\": \"100 tokens\", \"ru\": \"100 токенов\", \"tr\": \"100 token\", \"zh\": \"100 个代币\"}',100,NULL,NULL,49.99,'TRY',3,1,'2026-12-10 05:18:33.655','2026-12-10 05:18:33.655'),('getchaty_tokens_1500','token_pack','{\"de\": \"1500 Token\", \"en\": \"1500 tokens\", \"es\": \"1500 tokens\", \"fr\": \"1500 jetons\", \"hi\": \"1500 टोकन\", \"it\": \"1500 token\", \"ja\": \"1500トークン\", \"ko\": \"1500 토큰\", \"pt\": \"1500 tokens\", \"ru\": \"1500 токенов\", \"tr\": \"1500 token\", \"zh\": \"1500 个代币\"}',1500,NULL,NULL,499.99,'TRY',5,1,'2026-12-10 05:18:33.655','2026-12-10 05:18:33.655'),('getchaty_tokens_500','token_pack','{\"de\": \"500 Token\", \"en\": \"500 tokens\", \"es\": \"500 tokens\", \"fr\": \"500 jetons\", \"hi\": \"500 टोकन\", \"it\": \"500 token\", \"ja\": \"500トークン\", \"ko\": \"500 토큰\", \"pt\": \"500 tokens\", \"ru\": \"500 токенов\", \"tr\": \"500 token\", \"zh\": \"500 个代币\"}',500,NULL,NULL,199.99,'TRY',4,1,'2026-12-10 05:18:33.655','2026-12-10 05:18:33.655');
/*!40000 ALTER TABLE `billing_products` ENABLE KEYS */;
DROP TABLE IF EXISTS `chat_messages`;
CREATE TABLE `chat_messages` (
  `id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `chat_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `user_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `role` enum('user','assistant') COLLATE utf8mb4_unicode_ci NOT NULL,
  `content` mediumtext COLLATE utf8mb4_unicode_ci NOT NULL,
  `model_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `model_name` varchar(80) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `status` enum('done','failed') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'done',
  `feedback` enum('none','liked','disliked') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'none',
  `attachments` json DEFAULT NULL,
  `web_search` tinyint(1) NOT NULL DEFAULT '0',
  `source_label` varchar(200) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `client_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `reply_to_id` char(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `token_cost` int NOT NULL DEFAULT '0',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `ix_chat_messages_chat` (`chat_id`,`created_at`),
  KEY `ix_chat_messages_user` (`user_id`,`created_at`),
  CONSTRAINT `fk_chat_messages_chat_id` FOREIGN KEY (`chat_id`) REFERENCES `chats` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_chat_messages_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

/*!40000 ALTER TABLE `chat_messages` DISABLE KEYS */;
/*!40000 ALTER TABLE `chat_messages` ENABLE KEYS */;
DROP TABLE IF EXISTS `chats`;
CREATE TABLE `chats` (
  `id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `user_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `title` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kind` enum('standard','assistant','web','youtube','file','voice') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'standard',
  `model_id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `assistant_id` varchar(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `project_id` char(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `source_url` varchar(1000) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `last_message_preview` varchar(200) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `message_count` int NOT NULL DEFAULT '0',
  `is_saved` tinyint(1) NOT NULL DEFAULT '0',
  `settings` json DEFAULT NULL,
  `share_token` char(22) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `deleted_at` datetime(3) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_chats_share` (`share_token`),
  KEY `ix_chats_user_list` (`user_id`,`deleted_at`,`updated_at`),
  KEY `ix_chats_project` (`project_id`,`deleted_at`,`updated_at`),
  KEY `fk_chats_assistant_id` (`assistant_id`),
  FULLTEXT KEY `ft_chats_text` (`title`,`last_message_preview`) /*!50100 WITH PARSER `ngram` */ ,
  CONSTRAINT `fk_chats_assistant_id` FOREIGN KEY (`assistant_id`) REFERENCES `assistants` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_chats_project_id` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_chats_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

/*!40000 ALTER TABLE `chats` DISABLE KEYS */;
/*!40000 ALTER TABLE `chats` ENABLE KEYS */;
DROP TABLE IF EXISTS `comparison_answers`;
CREATE TABLE `comparison_answers` (
  `comparison_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `model_id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `model_name` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL,
  `content` mediumtext COLLATE utf8mb4_unicode_ci NOT NULL,
  `latency_ms` int NOT NULL,
  `is_selected` tinyint(1) NOT NULL DEFAULT '0',
  `feedback` enum('none','liked','disliked') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'none',
  `position` tinyint NOT NULL,
  PRIMARY KEY (`comparison_id`,`model_id`),
  KEY `ix_comparison_answers_pos` (`comparison_id`,`position`),
  CONSTRAINT `fk_comparison_answers_comparison_id` FOREIGN KEY (`comparison_id`) REFERENCES `comparisons` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

/*!40000 ALTER TABLE `comparison_answers` DISABLE KEYS */;
/*!40000 ALTER TABLE `comparison_answers` ENABLE KEYS */;
DROP TABLE IF EXISTS `comparisons`;
CREATE TABLE `comparisons` (
  `id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `user_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `chat_id` char(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `question` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `ix_comparisons_user` (`user_id`,`created_at`),
  KEY `ix_comparisons_chat` (`chat_id`),
  CONSTRAINT `fk_comparisons_chat_id` FOREIGN KEY (`chat_id`) REFERENCES `chats` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_comparisons_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

/*!40000 ALTER TABLE `comparisons` DISABLE KEYS */;
/*!40000 ALTER TABLE `comparisons` ENABLE KEYS */;
DROP TABLE IF EXISTS `entitlements`;
CREATE TABLE `entitlements` (
  `user_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `entitlement` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `product_id` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `store` varchar(32) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `expires_at` datetime(3) DEFAULT NULL,
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`user_id`,`entitlement`),
  CONSTRAINT `fk_entitlements_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

/*!40000 ALTER TABLE `entitlements` DISABLE KEYS */;
/*!40000 ALTER TABLE `entitlements` ENABLE KEYS */;
DROP TABLE IF EXISTS `faq_items`;
CREATE TABLE `faq_items` (
  `id` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL,
  `i18n` json NOT NULL,
  `sort_order` int NOT NULL DEFAULT '0',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `ix_faq_items_sort` (`sort_order`,`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

/*!40000 ALTER TABLE `faq_items` DISABLE KEYS */;
INSERT INTO `faq_items` VALUES ('cancel_subscription','{\"de\": {\"answer\": \"Du kannst dein Abo jederzeit in den Einstellungen deines App-Store- oder Google-Play-Kontos kündigen.\", \"question\": \"Wie kündige ich mein Abo?\"}, \"en\": {\"answer\": \"You can cancel your subscription at any time from your App Store or Google Play account settings.\", \"question\": \"How do I cancel my subscription?\"}, \"es\": {\"answer\": \"Puedes cancelar tu suscripción en cualquier momento desde los ajustes de tu cuenta de App Store o Google Play.\", \"question\": \"¿Cómo cancelo mi suscripción?\"}, \"fr\": {\"answer\": \"Vous pouvez résilier votre abonnement à tout moment dans les réglages de votre compte App Store ou Google Play.\", \"question\": \"Comment résilier mon abonnement ?\"}, \"hi\": {\"answer\": \"आप अपनी सदस्यता को App Store या Google Play खाते की सेटिंग से कभी भी रद्द कर सकते हैं।\", \"question\": \"मैं अपनी सदस्यता कैसे रद्द करूँ?\"}, \"it\": {\"answer\": \"Puoi annullare l\'abbonamento in qualsiasi momento dalle impostazioni del tuo account App Store o Google Play.\", \"question\": \"Come annullo l\'abbonamento?\"}, \"ja\": {\"answer\": \"App StoreまたはGoogle Playのアカウント設定からいつでも解約できます。\", \"question\": \"サブスクリプションを解約するには?\"}, \"ko\": {\"answer\": \"App Store 또는 Google Play 계정 설정에서 언제든지 구독을 해지할 수 있습니다.\", \"question\": \"구독은 어떻게 해지하나요?\"}, \"pt\": {\"answer\": \"Você pode cancelar a assinatura a qualquer momento nas configurações da sua conta da App Store ou do Google Play.\", \"question\": \"Como cancelo minha assinatura?\"}, \"ru\": {\"answer\": \"Подписку можно отменить в любое время в настройках аккаунта App Store или Google Play.\", \"question\": \"Как отменить подписку?\"}, \"tr\": {\"answer\": \"Aboneliğinizi App Store veya Google Play hesap ayarlarınızdan istediğiniz zaman iptal edebilirsiniz.\", \"question\": \"Aboneliğimi nasıl iptal ederim?\"}, \"zh\": {\"answer\": \"您可以随时在 App Store 或 Google Play 账户设置中取消订阅。\", \"question\": \"如何取消订阅?\"}}',20,'2026-12-10 05:18:35.962','2026-12-10 05:18:35.962'),('chat_storage','{\"de\": {\"answer\": \"Deine Chats werden sicher mit deinem Konto verknüpft gespeichert; du kannst sie jederzeit löschen.\", \"question\": \"Wo werden meine Chats gespeichert?\"}, \"en\": {\"answer\": \"Your chats are stored securely and linked to your account; you can delete them at any time.\", \"question\": \"Where are my chats stored?\"}, \"es\": {\"answer\": \"Tus chats se guardan de forma segura y vinculados a tu cuenta; puedes eliminarlos cuando quieras.\", \"question\": \"¿Dónde se guardan mis chats?\"}, \"fr\": {\"answer\": \"Vos conversations sont stockées en sécurité et liées à votre compte ; vous pouvez les supprimer à tout moment.\", \"question\": \"Où sont stockées mes conversations ?\"}, \"hi\": {\"answer\": \"आपकी चैट आपके खाते से जुड़ी रहकर सुरक्षित रूप से सहेजी जाती हैं; आप उन्हें कभी भी हटा सकते हैं।\", \"question\": \"मेरी चैट कहाँ सहेजी जाती हैं?\"}, \"it\": {\"answer\": \"Le tue chat sono salvate in modo sicuro e collegate al tuo account; puoi eliminarle quando vuoi.\", \"question\": \"Dove sono salvate le mie chat?\"}, \"ja\": {\"answer\": \"チャットはアカウントに紐づけて安全に保存され、いつでも削除できます。\", \"question\": \"チャットはどこに保存されますか?\"}, \"ko\": {\"answer\": \"대화는 계정에 연결되어 안전하게 저장되며 언제든지 삭제할 수 있습니다.\", \"question\": \"대화는 어디에 저장되나요?\"}, \"pt\": {\"answer\": \"Suas conversas são armazenadas com segurança e vinculadas à sua conta; você pode excluí-las quando quiser.\", \"question\": \"Onde minhas conversas ficam armazenadas?\"}, \"ru\": {\"answer\": \"Ваши чаты надёжно хранятся и привязаны к аккаунту; их можно удалить в любой момент.\", \"question\": \"Где хранятся мои чаты?\"}, \"tr\": {\"answer\": \"Sohbetleriniz hesabınıza bağlı olarak güvenle saklanır; istediğiniz zaman silebilirsiniz.\", \"question\": \"Sohbetlerim nerede saklanıyor?\"}, \"zh\": {\"answer\": \"您的聊天记录与账户关联并安全存储,您可以随时删除。\", \"question\": \"我的聊天记录存储在哪里?\"}}',30,'2026-12-10 05:18:35.977','2026-12-10 05:18:35.977'),('image_limits','{\"de\": {\"answer\": \"Im kostenlosen Tarif gibt es ein Tageslimit; im Pro-Tarif ist es deutlich höher.\", \"question\": \"Gibt es ein Limit für die Bildgenerierung?\"}, \"en\": {\"answer\": \"The free plan has a daily limit; the Pro plan limit is much higher.\", \"question\": \"Is there a limit on image generation?\"}, \"es\": {\"answer\": \"El plan gratuito tiene un límite diario; el de Pro es mucho más alto.\", \"question\": \"¿Hay un límite de generación de imágenes?\"}, \"fr\": {\"answer\": \"L\'offre gratuite a une limite quotidienne ; celle de Pro est beaucoup plus élevée.\", \"question\": \"Y a-t-il une limite de génération d\'images ?\"}, \"hi\": {\"answer\": \"निःशुल्क प्लान में दैनिक सीमा है; Pro प्लान में सीमा बहुत अधिक है।\", \"question\": \"क्या छवि निर्माण की कोई सीमा है?\"}, \"it\": {\"answer\": \"Il piano gratuito ha un limite giornaliero; quello Pro è molto più alto.\", \"question\": \"C\'è un limite per la generazione di immagini?\"}, \"ja\": {\"answer\": \"無料プランには1日の上限があり、Proプランの上限ははるかに高くなります。\", \"question\": \"画像生成に上限はありますか?\"}, \"ko\": {\"answer\": \"무료 플랜에는 일일 제한이 있으며 Pro 플랜의 한도는 훨씬 높습니다.\", \"question\": \"이미지 생성에 제한이 있나요?\"}, \"pt\": {\"answer\": \"O plano gratuito tem um limite diário; o limite do Pro é bem maior.\", \"question\": \"Existe um limite para geração de imagens?\"}, \"ru\": {\"answer\": \"В бесплатном плане есть дневной лимит; в Pro он значительно выше.\", \"question\": \"Есть ли лимит на создание изображений?\"}, \"tr\": {\"answer\": \"Ücretsiz planda günlük sınır vardır; Pro planda sınır çok daha yüksektir.\", \"question\": \"Görsel üretim sınırı var mı?\"}, \"zh\": {\"answer\": \"免费版有每日限制,Pro 版的限额要高得多。\", \"question\": \"图像生成有限制吗?\"}}',50,'2026-12-10 05:18:35.989','2026-12-10 05:18:35.989'),('models','{\"de\": {\"answer\": \"Im kostenlosen Tarif nutzt du die Standardmodelle, mit Pro alle erweiterten Modelle.\", \"question\": \"Welche Modelle kann ich nutzen?\"}, \"en\": {\"answer\": \"On the free plan you can use the standard models; on Pro you can use all advanced models.\", \"question\": \"Which models can I use?\"}, \"es\": {\"answer\": \"En el plan gratuito puedes usar los modelos estándar; en Pro, todos los modelos avanzados.\", \"question\": \"¿Qué modelos puedo usar?\"}, \"fr\": {\"answer\": \"Avec l\'offre gratuite, vous utilisez les modèles standard ; avec Pro, tous les modèles avancés.\", \"question\": \"Quels modèles puis-je utiliser ?\"}, \"hi\": {\"answer\": \"निःशुल्क प्लान में मानक मॉडल और Pro प्लान में सभी उन्नत मॉडल उपलब्ध हैं।\", \"question\": \"मैं कौन-से मॉडल उपयोग कर सकता हूँ?\"}, \"it\": {\"answer\": \"Con il piano gratuito usi i modelli standard; con Pro tutti i modelli avanzati.\", \"question\": \"Quali modelli posso usare?\"}, \"ja\": {\"answer\": \"無料プランでは標準モデル、Proプランではすべての高度なモデルをご利用いただけます。\", \"question\": \"どのモデルを使えますか?\"}, \"ko\": {\"answer\": \"무료 플랜에서는 표준 모델을, Pro 플랜에서는 모든 고급 모델을 사용할 수 있습니다.\", \"question\": \"어떤 모델을 사용할 수 있나요?\"}, \"pt\": {\"answer\": \"No plano gratuito você usa os modelos padrão; no Pro, todos os modelos avançados.\", \"question\": \"Quais modelos posso usar?\"}, \"ru\": {\"answer\": \"В бесплатном плане доступны стандартные модели, в Pro — все продвинутые модели.\", \"question\": \"Какие модели мне доступны?\"}, \"tr\": {\"answer\": \"Ücretsiz planda standart modelleri, Pro planda tüm gelişmiş modelleri kullanabilirsiniz.\", \"question\": \"Hangi modelleri kullanabilirim?\"}, \"zh\": {\"answer\": \"免费版可使用标准模型,Pro 版可使用所有高级模型。\", \"question\": \"我可以使用哪些模型?\"}}',40,'2026-12-10 05:18:35.985','2026-12-10 05:18:35.985'),('premium_features','{\"de\": {\"answer\": \"Alle Modelle, 1.000 Token pro Monat und werbefreie Nutzung.\", \"question\": \"Was beinhaltet Premium?\"}, \"en\": {\"answer\": \"All models, 1,000 tokens per month and an ad-free experience.\", \"question\": \"What does Premium include?\"}, \"es\": {\"answer\": \"Todos los modelos, 1.000 tokens al mes y uso sin anuncios.\", \"question\": \"¿Qué incluye Premium?\"}, \"fr\": {\"answer\": \"Tous les modèles, 1 000 jetons par mois et aucune publicité.\", \"question\": \"Que comprend Premium ?\"}, \"hi\": {\"answer\": \"सभी मॉडल, हर महीने 1,000 टोकन और विज्ञापन-मुक्त उपयोग।\", \"question\": \"प्रीमियम में क्या शामिल है?\"}, \"it\": {\"answer\": \"Tutti i modelli, 1.000 token al mese e nessuna pubblicità.\", \"question\": \"Cosa include Premium?\"}, \"ja\": {\"answer\": \"すべてのモデル、毎月1,000トークン、広告なしでご利用いただけます。\", \"question\": \"Premiumには何が含まれますか?\"}, \"ko\": {\"answer\": \"모든 모델, 매월 1,000 토큰, 광고 없는 사용이 포함됩니다.\", \"question\": \"프리미엄에는 무엇이 포함되나요?\"}, \"pt\": {\"answer\": \"Todos os modelos, 1.000 tokens por mês e uso sem anúncios.\", \"question\": \"O que o Premium inclui?\"}, \"ru\": {\"answer\": \"Все модели, 1 000 токенов в месяц и использование без рекламы.\", \"question\": \"Что входит в Premium?\"}, \"tr\": {\"answer\": \"Tüm modeller, aylık 1.000 token ve reklamsız kullanım.\", \"question\": \"Premium neleri kapsıyor?\"}, \"zh\": {\"answer\": \"所有模型、每月1,000个代币以及无广告体验。\", \"question\": \"高级版包含什么?\"}}',10,'2026-12-10 05:18:35.956','2026-12-10 05:18:35.956');
/*!40000 ALTER TABLE `faq_items` ENABLE KEYS */;
DROP TABLE IF EXISTS `feedback`;
CREATE TABLE `feedback` (
  `id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `user_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kind` varchar(24) COLLATE utf8mb4_unicode_ci NOT NULL,
  `text` varchar(4000) COLLATE utf8mb4_unicode_ci NOT NULL,
  `screenshot_media_id` char(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `app_locale` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `ix_feedback_1` (`user_id`,`created_at`),
  KEY `ix_feedback_2` (`created_at`),
  KEY `fk_feedback_screenshot_media_id` (`screenshot_media_id`),
  CONSTRAINT `fk_feedback_screenshot_media_id` FOREIGN KEY (`screenshot_media_id`) REFERENCES `media` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_feedback_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

/*!40000 ALTER TABLE `feedback` DISABLE KEYS */;
/*!40000 ALTER TABLE `feedback` ENABLE KEYS */;
DROP TABLE IF EXISTS `flywork_apps`;
CREATE TABLE `flywork_apps` (
  `id` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(60) COLLATE utf8mb4_unicode_ci NOT NULL,
  `i18n` json NOT NULL,
  `icon_url` varchar(512) COLLATE utf8mb4_unicode_ci NOT NULL,
  `store_url_ios` varchar(512) COLLATE utf8mb4_unicode_ci NOT NULL,
  `store_url_android` varchar(512) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `sort_order` int NOT NULL DEFAULT '0',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `ix_flywork_apps_sort` (`sort_order`,`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

/*!40000 ALTER TABLE `flywork_apps` DISABLE KEYS */;
INSERT INTO `flywork_apps` VALUES ('friendify','Friendify','{\"de\": {\"tagline\": \"Dein Chat-Begleiter\"}, \"en\": {\"tagline\": \"Your chat companion\"}, \"es\": {\"tagline\": \"Tu compañero de chat\"}, \"fr\": {\"tagline\": \"Votre compagnon de discussion\"}, \"hi\": {\"tagline\": \"आपका चैट साथी\"}, \"it\": {\"tagline\": \"Il tuo compagno di chat\"}, \"ja\": {\"tagline\": \"あなたのチャット仲間\"}, \"ko\": {\"tagline\": \"나의 대화 친구\"}, \"pt\": {\"tagline\": \"Seu companheiro de conversa\"}, \"ru\": {\"tagline\": \"Ваш собеседник\"}, \"tr\": {\"tagline\": \"Sohbet arkadaşınız\"}, \"zh\": {\"tagline\": \"您的聊天伙伴\"}}','assets/images/img_friendify.jpg','https://apps.apple.com/app/id000000003',NULL,30,'2026-12-10 05:18:36.017','2026-12-10 05:18:36.017'),('lingola','Lingola','{\"de\": {\"tagline\": \"Sprachen lernen durch Sprechen\"}, \"en\": {\"tagline\": \"Learn languages by speaking\"}, \"es\": {\"tagline\": \"Aprende idiomas hablando\"}, \"fr\": {\"tagline\": \"Apprenez les langues en parlant\"}, \"hi\": {\"tagline\": \"बोलकर भाषाएँ सीखें\"}, \"it\": {\"tagline\": \"Impara le lingue parlando\"}, \"ja\": {\"tagline\": \"話しながら語学を学ぼう\"}, \"ko\": {\"tagline\": \"말하면서 언어를 배우세요\"}, \"pt\": {\"tagline\": \"Aprenda idiomas falando\"}, \"ru\": {\"tagline\": \"Учите языки в разговоре\"}, \"tr\": {\"tagline\": \"Konuşarak dil öğrenin\"}, \"zh\": {\"tagline\": \"边说边学语言\"}}','assets/images/img_lingola.jpg','https://apps.apple.com/app/id000000002',NULL,20,'2026-12-10 05:18:36.008','2026-12-10 05:18:36.008'),('mindcoach','MindCoach','{\"de\": {\"tagline\": \"Mentales Wohlbefinden und tägliche Unterstützung\"}, \"en\": {\"tagline\": \"Mental well-being and daily support\"}, \"es\": {\"tagline\": \"Bienestar mental y apoyo diario\"}, \"fr\": {\"tagline\": \"Bien-être mental et soutien au quotidien\"}, \"hi\": {\"tagline\": \"मानसिक स्वास्थ्य और दैनिक सहयोग\"}, \"it\": {\"tagline\": \"Benessere mentale e supporto quotidiano\"}, \"ja\": {\"tagline\": \"心の健康と毎日のサポート\"}, \"ko\": {\"tagline\": \"정신 건강과 일상 지원\"}, \"pt\": {\"tagline\": \"Bem-estar mental e apoio diário\"}, \"ru\": {\"tagline\": \"Душевное благополучие и ежедневная поддержка\"}, \"tr\": {\"tagline\": \"Zihinsel iyi oluş ve günlük destek\"}, \"zh\": {\"tagline\": \"心理健康与日常支持\"}}','assets/images/img_mindcoach.jpg','https://apps.apple.com/app/id000000001',NULL,10,'2026-12-10 05:18:36.002','2026-12-10 05:18:36.002'),('yogiface','Yogiface','{\"de\": {\"tagline\": \"Gesichtsyoga und Pflegeroutine\"}, \"en\": {\"tagline\": \"Face yoga and care routine\"}, \"es\": {\"tagline\": \"Yoga facial y rutina de cuidado\"}, \"fr\": {\"tagline\": \"Yoga du visage et routine de soin\"}, \"hi\": {\"tagline\": \"फेस योगा और देखभाल दिनचर्या\"}, \"it\": {\"tagline\": \"Yoga facciale e routine di cura\"}, \"ja\": {\"tagline\": \"フェイスヨガとケアの習慣\"}, \"ko\": {\"tagline\": \"얼굴 요가와 케어 루틴\"}, \"pt\": {\"tagline\": \"Yoga facial e rotina de cuidados\"}, \"ru\": {\"tagline\": \"Йога для лица и уход\"}, \"tr\": {\"tagline\": \"Yüz yogası ve bakım rutini\"}, \"zh\": {\"tagline\": \"面部瑜伽与护理日常\"}}','assets/images/img_yogiface.jpg','https://apps.apple.com/app/id000000004',NULL,40,'2026-12-10 05:18:36.021','2026-12-10 05:18:36.021');
/*!40000 ALTER TABLE `flywork_apps` ENABLE KEYS */;
DROP TABLE IF EXISTS `generated_media`;
CREATE TABLE `generated_media` (
  `id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `user_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kind` enum('image','video') COLLATE utf8mb4_unicode_ci NOT NULL,
  `tool` enum('image_generator','video_generator','image_transformer') COLLATE utf8mb4_unicode_ci NOT NULL,
  `prompt` varchar(2000) COLLATE utf8mb4_unicode_ci NOT NULL,
  `style_key` varchar(32) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `aspect_ratio` varchar(8) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '1:1',
  `token_cost` int NOT NULL,
  `path_full` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `path_thumb` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `variation_paths` json DEFAULT NULL,
  `duration_sec` int DEFAULT NULL,
  `source_media_id` char(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `is_saved` tinyint(1) NOT NULL DEFAULT '0',
  `project_id` char(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `task_id` char(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `deleted_at` datetime(3) DEFAULT NULL,
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `ix_generated_media_user` (`user_id`,`deleted_at`,`created_at`),
  KEY `ix_generated_media_project` (`project_id`,`deleted_at`,`created_at`),
  KEY `ix_generated_media_task` (`task_id`),
  KEY `fk_generated_media_source_media_id` (`source_media_id`),
  FULLTEXT KEY `ft_generated_media_prompt` (`prompt`) /*!50100 WITH PARSER `ngram` */ ,
  CONSTRAINT `fk_generated_media_project_id` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_generated_media_source_media_id` FOREIGN KEY (`source_media_id`) REFERENCES `media` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_generated_media_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

/*!40000 ALTER TABLE `generated_media` DISABLE KEYS */;
/*!40000 ALTER TABLE `generated_media` ENABLE KEYS */;
DROP TABLE IF EXISTS `idempotency_keys`;
CREATE TABLE `idempotency_keys` (
  `user_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `idem_key` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `request_hash` char(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `status_code` smallint DEFAULT NULL,
  `response` json DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`user_id`,`idem_key`),
  KEY `ix_idempotency_created` (`created_at`),
  CONSTRAINT `fk_idempotency_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

/*!40000 ALTER TABLE `idempotency_keys` DISABLE KEYS */;
/*!40000 ALTER TABLE `idempotency_keys` ENABLE KEYS */;
DROP TABLE IF EXISTS `job_runs`;
CREATE TABLE `job_runs` (
  `name` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `last_started_at` datetime(3) DEFAULT NULL,
  `last_finished_at` datetime(3) DEFAULT NULL,
  `last_error` varchar(1000) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

/*!40000 ALTER TABLE `job_runs` DISABLE KEYS */;
/*!40000 ALTER TABLE `job_runs` ENABLE KEYS */;
DROP TABLE IF EXISTS `media`;
CREATE TABLE `media` (
  `id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `user_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kind` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
  `path_full` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `path_thumb` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `width` int NOT NULL,
  `height` int NOT NULL,
  `blurhash` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `bytes` int NOT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `ix_media_user` (`user_id`,`created_at`),
  CONSTRAINT `fk_media_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

/*!40000 ALTER TABLE `media` DISABLE KEYS */;
/*!40000 ALTER TABLE `media` ENABLE KEYS */;
DROP TABLE IF EXISTS `mission_runs`;
CREATE TABLE `mission_runs` (
  `id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `user_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `template_id` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
  `goal` varchar(2000) COLLATE utf8mb4_unicode_ci NOT NULL,
  `file_id` char(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `status` enum('running','completed','failed','cancelled') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'running',
  `steps` json NOT NULL,
  `completed_steps` int NOT NULL DEFAULT '0',
  `report` json NOT NULL,
  `task_id` char(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `is_saved` tinyint(1) NOT NULL DEFAULT '0',
  `token_cost` int NOT NULL DEFAULT '0',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `ix_mission_runs_1` (`user_id`,`created_at`),
  KEY `fk_mission_runs_template_id` (`template_id`),
  KEY `fk_mission_runs_file_id` (`file_id`),
  CONSTRAINT `fk_mission_runs_file_id` FOREIGN KEY (`file_id`) REFERENCES `user_files` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_mission_runs_template_id` FOREIGN KEY (`template_id`) REFERENCES `mission_templates` (`id`),
  CONSTRAINT `fk_mission_runs_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

/*!40000 ALTER TABLE `mission_runs` DISABLE KEYS */;
/*!40000 ALTER TABLE `mission_runs` ENABLE KEYS */;
DROP TABLE IF EXISTS `mission_templates`;
CREATE TABLE `mission_templates` (
  `id` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
  `category` enum('work','education','personal') COLLATE utf8mb4_unicode_ci NOT NULL,
  `i18n` json NOT NULL,
  `estimated_minutes` int NOT NULL,
  `icon_key` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL,
  `steps` json NOT NULL,
  `requires_file` tinyint(1) NOT NULL DEFAULT '0',
  `token_cost` int NOT NULL DEFAULT '5',
  `sort_order` int NOT NULL DEFAULT '0',
  `is_active` tinyint(1) NOT NULL DEFAULT '1',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `ix_mission_templates_1` (`is_active`,`sort_order`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

/*!40000 ALTER TABLE `mission_templates` DISABLE KEYS */;
INSERT INTO `mission_templates` VALUES ('mt_1','work','{\"de\": {\"title\": \"Marktforschung\", \"description\": \"Wettbewerber-, Preis- und Trendübersicht für ein Produkt oder eine Branche\"}, \"en\": {\"title\": \"Market research\", \"description\": \"Competitor, price and trend summary for a product or industry\"}, \"es\": {\"title\": \"Estudio de mercado\", \"description\": \"Resumen de competidores, precios y tendencias de un producto o sector\"}, \"fr\": {\"title\": \"Étude de marché\", \"description\": \"Synthèse des concurrents, des prix et des tendances pour un produit ou un secteur\"}, \"hi\": {\"title\": \"बाज़ार अनुसंधान\", \"description\": \"किसी उत्पाद या उद्योग के प्रतिस्पर्धियों, कीमतों और रुझानों का सार\"}, \"it\": {\"title\": \"Ricerca di mercato\", \"description\": \"Sintesi di concorrenti, prezzi e tendenze per un prodotto o settore\"}, \"ja\": {\"title\": \"市場調査\", \"description\": \"製品や業界の競合・価格・トレンドを要約\"}, \"ko\": {\"title\": \"시장 조사\", \"description\": \"제품이나 산업의 경쟁사, 가격, 트렌드 요약\"}, \"pt\": {\"title\": \"Pesquisa de mercado\", \"description\": \"Resumo de concorrentes, preços e tendências de um produto ou setor\"}, \"ru\": {\"title\": \"Исследование рынка\", \"description\": \"Сводка по конкурентам, ценам и трендам для продукта или отрасли\"}, \"tr\": {\"title\": \"Pazar araştırması\", \"description\": \"Bir ürün veya sektör için rakip, fiyat ve trend özeti\"}, \"zh\": {\"title\": \"市场调研\", \"description\": \"针对产品或行业的竞争对手、价格与趋势摘要\"}}',3,'market_research','[{\"key\": \"scope\", \"title_i18n\": {\"en\": \"Define the scope\", \"tr\": \"Kapsamı belirle\"}, \"instruction\": \"Hedefi analiz et; pazarı, hedef kitleyi ve cevaplanacak ana soruları kısaca tanımla.\"}, {\"key\": \"competitors\", \"title_i18n\": {\"en\": \"Review competitors\", \"tr\": \"Rakipleri incele\"}, \"instruction\": \"Önemli rakipleri, güçlü ve zayıf yönlerini ve konumlandırmalarını listele.\"}, {\"key\": \"pricing\", \"title_i18n\": {\"en\": \"Compare pricing\", \"tr\": \"Fiyatları karşılaştır\"}, \"instruction\": \"Fiyat aralıklarını, fiyatlandırma modellerini ve fark yaratan noktaları özetle.\"}, {\"key\": \"report\", \"title_i18n\": {\"en\": \"Write the report\", \"tr\": \"Rapor yaz\"}, \"instruction\": \"Önceki adımlardan pazar özeti, rakipler, fiyatlar, trendler ve öneriler bölümlerini yaz.\"}]',0,5,10,1,'2026-12-10 05:18:35.669','2026-12-10 05:18:35.669'),('mt_2','work','{\"de\": {\"title\": \"Präsentation erstellen\", \"description\": \"Nenne ein Thema und erhalte Überschriften, Inhalte und Sprechernotizen\"}, \"en\": {\"title\": \"Prepare a presentation\", \"description\": \"Give a topic; get headings, content and speaker notes\"}, \"es\": {\"title\": \"Preparar una presentación\", \"description\": \"Indica un tema y recibe títulos, contenido y notas del orador\"}, \"fr\": {\"title\": \"Préparer une présentation\", \"description\": \"Donnez un sujet et recevez titres, contenu et notes de l’orateur\"}, \"hi\": {\"title\": \"प्रेजेंटेशन तैयार करें\", \"description\": \"विषय बताएँ; शीर्षक, सामग्री और वक्ता के नोट्स पाएँ\"}, \"it\": {\"title\": \"Prepara una presentazione\", \"description\": \"Indica un argomento e ricevi titoli, contenuti e note per il relatore\"}, \"ja\": {\"title\": \"プレゼンを作成\", \"description\": \"テーマを入力すると、見出し・内容・発表者ノートを作成\"}, \"ko\": {\"title\": \"발표 자료 만들기\", \"description\": \"주제를 입력하면 제목, 내용, 발표자 노트를 만들어 드려요\"}, \"pt\": {\"title\": \"Preparar apresentação\", \"description\": \"Informe o tema e receba títulos, conteúdo e notas do apresentador\"}, \"ru\": {\"title\": \"Подготовить презентацию\", \"description\": \"Укажи тему и получи заголовки, содержание и заметки докладчика\"}, \"tr\": {\"title\": \"Sunum hazırla\", \"description\": \"Konunu ver; başlıklar, içerik ve konuşmacı notları gelsin\"}, \"zh\": {\"title\": \"制作演示文稿\", \"description\": \"提供主题，即可获得标题、内容和演讲者备注\"}}',2,'presentation','[{\"key\": \"outline\", \"title_i18n\": {\"en\": \"Draft the outline\", \"tr\": \"Taslak çıkar\"}, \"instruction\": \"Konu için slayt başlıklarından oluşan mantıklı bir akış çıkar.\"}, {\"key\": \"content\", \"title_i18n\": {\"en\": \"Write the content\", \"tr\": \"İçeriği yaz\"}, \"instruction\": \"Her slayt için kısa madde işaretli içerik yaz.\"}, {\"key\": \"report\", \"title_i18n\": {\"en\": \"Add speaker notes\", \"tr\": \"Notları ekle\"}, \"instruction\": \"Slaytları ve konuşmacı notlarını bölümler halinde düzenle; her bölüm bir slayt olsun.\"}]',0,5,20,1,'2026-12-10 05:18:35.679','2026-12-10 05:18:35.679'),('mt_3','personal','{\"de\": {\"title\": \"Reiseplan\", \"description\": \"Tagesgenaue Route nach Datum und Budget\"}, \"en\": {\"title\": \"Travel plan\", \"description\": \"Day-by-day itinerary based on dates and budget\"}, \"es\": {\"title\": \"Plan de viaje\", \"description\": \"Ruta día a día según fechas y presupuesto\"}, \"fr\": {\"title\": \"Plan de voyage\", \"description\": \"Itinéraire jour par jour selon les dates et le budget\"}, \"hi\": {\"title\": \"यात्रा योजना\", \"description\": \"तारीख़ों और बजट के अनुसार दिन-प्रतिदिन का कार्यक्रम\"}, \"it\": {\"title\": \"Piano di viaggio\", \"description\": \"Itinerario giorno per giorno in base a date e budget\"}, \"ja\": {\"title\": \"旅行プラン\", \"description\": \"日程と予算に合わせた日ごとのルート\"}, \"ko\": {\"title\": \"여행 계획\", \"description\": \"날짜와 예산에 맞춘 일별 일정\"}, \"pt\": {\"title\": \"Plano de viagem\", \"description\": \"Roteiro dia a dia conforme datas e orçamento\"}, \"ru\": {\"title\": \"План путешествия\", \"description\": \"Маршрут по дням с учётом дат и бюджета\"}, \"tr\": {\"title\": \"Seyahat planı\", \"description\": \"Tarih ve bütçeye göre gün gün rota\"}, \"zh\": {\"title\": \"旅行计划\", \"description\": \"根据日期和预算制定的每日行程\"}}',2,'travel_plan','[{\"key\": \"research\", \"title_i18n\": {\"en\": \"Research the destination\", \"tr\": \"Rotayı araştır\"}, \"instruction\": \"Hedefteki görülecek yerleri, ulaşımı ve mevsimsel notları bütçeye göre özetle.\"}, {\"key\": \"itinerary\", \"title_i18n\": {\"en\": \"Plan the days\", \"tr\": \"Günleri planla\"}, \"instruction\": \"Gün gün program çıkar; yerleri mantıklı sırayla grupla.\"}, {\"key\": \"report\", \"title_i18n\": {\"en\": \"Compile the plan\", \"tr\": \"Planı derle\"}, \"instruction\": \"Günlük plan, tahmini bütçe ve pratik ipuçlarını bölümler halinde yaz.\"}]',0,5,30,1,'2026-12-10 05:18:35.685','2026-12-10 05:18:35.685'),('mt_4','work','{\"de\": {\"title\": \"Lebenslauf verbessern\", \"description\": \"Lade deinen Lebenslauf hoch und erhalte Lücken und Verbesserungsvorschläge\"}, \"en\": {\"title\": \"Improve your CV\", \"description\": \"Upload your resume; get gaps and suggestions\"}, \"es\": {\"title\": \"Mejora tu CV\", \"description\": \"Sube tu currículum y recibe carencias y sugerencias\"}, \"fr\": {\"title\": \"Améliorer votre CV\", \"description\": \"Importez votre CV et obtenez les lacunes et des suggestions\"}, \"hi\": {\"title\": \"अपना सीवी बेहतर करें\", \"description\": \"अपना रिज़्यूमे अपलोड करें; कमियाँ और सुझाव पाएँ\"}, \"it\": {\"title\": \"Migliora il tuo CV\", \"description\": \"Carica il tuo curriculum e ricevi lacune e suggerimenti\"}, \"ja\": {\"title\": \"履歴書を改善\", \"description\": \"履歴書をアップロードして、不足点と改善案を取得\"}, \"ko\": {\"title\": \"이력서 개선\", \"description\": \"이력서를 올리면 부족한 점과 제안을 알려 드려요\"}, \"pt\": {\"title\": \"Melhore seu currículo\", \"description\": \"Envie seu currículo e receba lacunas e sugestões\"}, \"ru\": {\"title\": \"Улучши резюме\", \"description\": \"Загрузи резюме и получи замечания и рекомендации\"}, \"tr\": {\"title\": \"CV\'ni iyileştir\", \"description\": \"Özgeçmişini yükle; eksikleri ve öneriler\"}, \"zh\": {\"title\": \"优化你的简历\", \"description\": \"上传简历，获取不足之处和改进建议\"}}',1,'cv_improve','[{\"key\": \"review\", \"title_i18n\": {\"en\": \"Review the CV\", \"tr\": \"CV\'yi incele\"}, \"instruction\": \"Verilen özgeçmiş metnini incele; güçlü yönleri ve eksikleri belirle.\"}, {\"key\": \"report\", \"title_i18n\": {\"en\": \"Write suggestions\", \"tr\": \"Öneri yaz\"}, \"instruction\": \"Eksikleri ve somut iyileştirme önerilerini, örnek ifadelerle bölümler halinde yaz.\"}]',1,5,40,1,'2026-12-10 05:18:35.692','2026-12-10 05:18:35.692'),('mt_5','education','{\"de\": {\"title\": \"Blogbeitrag schreiben\", \"description\": \"Entwurf, Titel und Meta-Beschreibung zu einem Stichwort\"}, \"en\": {\"title\": \"Write a blog post\", \"description\": \"Draft, title and meta description from a keyword\"}, \"es\": {\"title\": \"Escribir una entrada de blog\", \"description\": \"Borrador, título y metadescripción a partir de una palabra clave\"}, \"fr\": {\"title\": \"Rédiger un article de blog\", \"description\": \"Brouillon, titre et méta-description à partir d’un mot-clé\"}, \"hi\": {\"title\": \"ब्लॉग पोस्ट लिखें\", \"description\": \"कीवर्ड से ड्राफ़्ट, शीर्षक और मेटा विवरण पाएँ\"}, \"it\": {\"title\": \"Scrivi un post per il blog\", \"description\": \"Bozza, titolo e meta descrizione a partire da una parola chiave\"}, \"ja\": {\"title\": \"ブログ記事を書く\", \"description\": \"キーワードから下書き・タイトル・メタ説明を作成\"}, \"ko\": {\"title\": \"블로그 글 쓰기\", \"description\": \"키워드로 초안, 제목, 메타 설명을 작성\"}, \"pt\": {\"title\": \"Escrever um post de blog\", \"description\": \"Rascunho, título e meta descrição a partir de uma palavra-chave\"}, \"ru\": {\"title\": \"Написать статью для блога\", \"description\": \"Черновик, заголовок и мета-описание по ключевому слову\"}, \"tr\": {\"title\": \"Blog yazısı yaz\", \"description\": \"Anahtar kelimeye göre taslak, başlık ve meta açıklama\"}, \"zh\": {\"title\": \"撰写博客文章\", \"description\": \"根据关键词生成草稿、标题和元描述\"}}',2,'blog_post','[{\"key\": \"angle\", \"title_i18n\": {\"en\": \"Choose the angle\", \"tr\": \"Açıyı belirle\"}, \"instruction\": \"Anahtar kelime için hedef kitleyi, arama niyetini ve yazının açısını belirle.\"}, {\"key\": \"draft\", \"title_i18n\": {\"en\": \"Write the draft\", \"tr\": \"Taslağı yaz\"}, \"instruction\": \"Başlık hiyerarşisiyle tam bir blog yazısı taslağı yaz.\"}, {\"key\": \"report\", \"title_i18n\": {\"en\": \"Title and meta\", \"tr\": \"Başlık ve meta\"}, \"instruction\": \"Başlık alternatifleri, meta açıklama ve yazının son halini bölümler halinde ver.\"}]',0,5,50,1,'2026-12-10 05:18:35.700','2026-12-10 05:18:35.700');
/*!40000 ALTER TABLE `mission_templates` ENABLE KEYS */;
DROP TABLE IF EXISTS `projects`;
CREATE TABLE `projects` (
  `id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `user_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL,
  `item_count` int NOT NULL DEFAULT '0',
  `share_token` char(22) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deleted_at` datetime(3) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_projects_share` (`share_token`),
  KEY `ix_projects_user_list` (`user_id`,`deleted_at`,`updated_at`),
  FULLTEXT KEY `ft_projects_name` (`name`) /*!50100 WITH PARSER `ngram` */ ,
  CONSTRAINT `fk_projects_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

/*!40000 ALTER TABLE `projects` DISABLE KEYS */;
/*!40000 ALTER TABLE `projects` ENABLE KEYS */;
DROP TABLE IF EXISTS `purchases`;
CREATE TABLE `purchases` (
  `id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `user_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `product_id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `store_transaction_id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `store` varchar(32) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `granted` json DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_purchases_tx` (`store_transaction_id`),
  KEY `ix_purchases_user` (`user_id`),
  KEY `ix_purchases_user_created` (`user_id`,`created_at`),
  CONSTRAINT `fk_purchases_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

/*!40000 ALTER TABLE `purchases` DISABLE KEYS */;
/*!40000 ALTER TABLE `purchases` ENABLE KEYS */;
DROP TABLE IF EXISTS `push_outbox`;
CREATE TABLE `push_outbox` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `user_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `template` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `params` json DEFAULT NULL,
  `data` json DEFAULT NULL,
  `collapse_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `status` enum('pending','sent','failed','skipped') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'pending',
  `attempts` int NOT NULL DEFAULT '0',
  `next_attempt_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `last_error` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `sent_at` datetime(3) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `ix_push_outbox_due` (`status`,`next_attempt_at`),
  KEY `fk_push_outbox_user` (`user_id`),
  CONSTRAINT `fk_push_outbox_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

/*!40000 ALTER TABLE `push_outbox` DISABLE KEYS */;
/*!40000 ALTER TABLE `push_outbox` ENABLE KEYS */;
DROP TABLE IF EXISTS `refresh_tokens`;
CREATE TABLE `refresh_tokens` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `user_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `token_hash` char(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `expires_at` datetime(3) NOT NULL,
  `revoked_at` datetime(3) DEFAULT NULL,
  `replaced_by_id` bigint unsigned DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_refresh_tokens_hash` (`token_hash`),
  KEY `ix_refresh_tokens_user` (`user_id`),
  CONSTRAINT `fk_refresh_tokens_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

/*!40000 ALTER TABLE `refresh_tokens` DISABLE KEYS */;
/*!40000 ALTER TABLE `refresh_tokens` ENABLE KEYS */;
DROP TABLE IF EXISTS `release_notes`;
CREATE TABLE `release_notes` (
  `version` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL,
  `released_at` datetime(3) NOT NULL,
  `i18n` json NOT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`version`),
  KEY `ix_release_notes_1` (`released_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

/*!40000 ALTER TABLE `release_notes` DISABLE KEYS */;
INSERT INTO `release_notes` VALUES ('2.1','2026-07-01 00:00:00.000','{\"de\": [{\"body\": \"Alle deine Werke an einem Ort.\", \"title\": \"Bibliothek\", \"icon_key\": \"image\"}], \"en\": [{\"body\": \"All your creations in one place.\", \"title\": \"Library\", \"icon_key\": \"image\"}], \"es\": [{\"body\": \"Todas tus creaciones en un solo lugar.\", \"title\": \"Biblioteca\", \"icon_key\": \"image\"}], \"fr\": [{\"body\": \"Toutes vos créations au même endroit.\", \"title\": \"Bibliothèque\", \"icon_key\": \"image\"}], \"hi\": [{\"body\": \"आपकी सभी रचनाएँ एक ही जगह।\", \"title\": \"लाइब्रेरी\", \"icon_key\": \"image\"}], \"it\": [{\"body\": \"Tutte le tue creazioni in un unico posto.\", \"title\": \"Libreria\", \"icon_key\": \"image\"}], \"ja\": [{\"body\": \"すべての作品を一か所に。\", \"title\": \"ライブラリ\", \"icon_key\": \"image\"}], \"ko\": [{\"body\": \"모든 작품을 한곳에서.\", \"title\": \"라이브러리\", \"icon_key\": \"image\"}], \"pt\": [{\"body\": \"Todas as suas criações em um só lugar.\", \"title\": \"Biblioteca\", \"icon_key\": \"image\"}], \"ru\": [{\"body\": \"Все ваши работы в одном месте.\", \"title\": \"Библиотека\", \"icon_key\": \"image\"}], \"tr\": [{\"body\": \"Tüm üretimleriniz tek yerde.\", \"title\": \"Kütüphane\", \"icon_key\": \"image\"}], \"zh\": [{\"body\": \"您的所有作品集中在一处。\", \"title\": \"资料库\", \"icon_key\": \"image\"}]}','2026-12-10 05:18:36.047','2026-12-10 05:18:36.047'),('2.2','2026-08-01 00:00:00.000','{\"de\": [{\"body\": \"Sieh die Antworten zweier Modelle nebeneinander.\", \"title\": \"Modellvergleich\", \"icon_key\": \"chat\"}], \"en\": [{\"body\": \"See two models\' answers side by side.\", \"title\": \"Model comparison\", \"icon_key\": \"chat\"}], \"es\": [{\"body\": \"Mira las respuestas de dos modelos lado a lado.\", \"title\": \"Comparación de modelos\", \"icon_key\": \"chat\"}], \"fr\": [{\"body\": \"Voyez les réponses de deux modèles côte à côte.\", \"title\": \"Comparaison de modèles\", \"icon_key\": \"chat\"}], \"hi\": [{\"body\": \"दो मॉडलों के जवाब साथ-साथ देखें।\", \"title\": \"मॉडल तुलना\", \"icon_key\": \"chat\"}], \"it\": [{\"body\": \"Guarda le risposte di due modelli affiancate.\", \"title\": \"Confronto tra modelli\", \"icon_key\": \"chat\"}], \"ja\": [{\"body\": \"2つのモデルの回答を並べて表示します。\", \"title\": \"モデル比較\", \"icon_key\": \"chat\"}], \"ko\": [{\"body\": \"두 모델의 답변을 나란히 비교해 보세요.\", \"title\": \"모델 비교\", \"icon_key\": \"chat\"}], \"pt\": [{\"body\": \"Veja as respostas de dois modelos lado a lado.\", \"title\": \"Comparação de modelos\", \"icon_key\": \"chat\"}], \"ru\": [{\"body\": \"Смотрите ответы двух моделей рядом.\", \"title\": \"Сравнение моделей\", \"icon_key\": \"chat\"}], \"tr\": [{\"body\": \"İki modelin yanıtlarını yan yana görün.\", \"title\": \"Model karşılaştırma\", \"icon_key\": \"chat\"}], \"zh\": [{\"body\": \"并排查看两个模型的回答。\", \"title\": \"模型对比\", \"icon_key\": \"chat\"}]}','2026-12-10 05:18:36.043','2026-12-10 05:18:36.043'),('2.3','2026-09-01 00:00:00.000','{\"de\": [{\"body\": \"Bündle deine Chats in Projekten.\", \"title\": \"Projekte hinzugefügt\", \"icon_key\": \"chat\"}, {\"body\": \"Die Antwortzeiten sind kürzer.\", \"title\": \"Schnellere Antworten\", \"icon_key\": \"image\"}], \"en\": [{\"body\": \"Group your chats into projects.\", \"title\": \"Projects added\", \"icon_key\": \"chat\"}, {\"body\": \"Response times are shorter.\", \"title\": \"Faster replies\", \"icon_key\": \"image\"}], \"es\": [{\"body\": \"Reúne tus chats en proyectos.\", \"title\": \"Proyectos añadidos\", \"icon_key\": \"chat\"}, {\"body\": \"Los tiempos de respuesta son más cortos.\", \"title\": \"Respuestas más rápidas\", \"icon_key\": \"image\"}], \"fr\": [{\"body\": \"Regroupez vos conversations dans des projets.\", \"title\": \"Projets ajoutés\", \"icon_key\": \"chat\"}, {\"body\": \"Les temps de réponse sont plus courts.\", \"title\": \"Réponses plus rapides\", \"icon_key\": \"image\"}], \"hi\": [{\"body\": \"अपनी चैट को प्रोजेक्ट में समेटें।\", \"title\": \"प्रोजेक्ट जोड़े गए\", \"icon_key\": \"chat\"}, {\"body\": \"प्रतिक्रिया समय कम हुआ।\", \"title\": \"तेज़ जवाब\", \"icon_key\": \"image\"}], \"it\": [{\"body\": \"Raccogli le tue chat nei progetti.\", \"title\": \"Progetti aggiunti\", \"icon_key\": \"chat\"}, {\"body\": \"I tempi di risposta sono più brevi.\", \"title\": \"Risposte più veloci\", \"icon_key\": \"image\"}], \"ja\": [{\"body\": \"チャットをプロジェクトにまとめましょう。\", \"title\": \"プロジェクトを追加\", \"icon_key\": \"chat\"}, {\"body\": \"応答時間が短くなりました。\", \"title\": \"返信が高速に\", \"icon_key\": \"image\"}], \"ko\": [{\"body\": \"대화를 프로젝트로 모아 보세요.\", \"title\": \"프로젝트 추가\", \"icon_key\": \"chat\"}, {\"body\": \"응답 시간이 단축되었습니다.\", \"title\": \"더 빠른 답변\", \"icon_key\": \"image\"}], \"pt\": [{\"body\": \"Reúna suas conversas em projetos.\", \"title\": \"Projetos adicionados\", \"icon_key\": \"chat\"}, {\"body\": \"Os tempos de resposta ficaram menores.\", \"title\": \"Respostas mais rápidas\", \"icon_key\": \"image\"}], \"ru\": [{\"body\": \"Собирайте чаты в проекты.\", \"title\": \"Добавлены проекты\", \"icon_key\": \"chat\"}, {\"body\": \"Время ответа сократилось.\", \"title\": \"Ответы быстрее\", \"icon_key\": \"image\"}], \"tr\": [{\"body\": \"Sohbetlerinizi projelerde toplayın.\", \"title\": \"Projeler eklendi\", \"icon_key\": \"chat\"}, {\"body\": \"Yanıt süreleri kısaldı.\", \"title\": \"Daha hızlı yanıtlar\", \"icon_key\": \"image\"}], \"zh\": [{\"body\": \"将聊天整理到项目中。\", \"title\": \"新增项目\", \"icon_key\": \"chat\"}, {\"body\": \"响应时间缩短了。\", \"title\": \"回复更快\", \"icon_key\": \"image\"}]}','2026-12-10 05:18:36.036','2026-12-10 05:18:36.036'),('2.4','2026-10-01 00:00:00.000','{\"de\": [{\"body\": \"Natürlichere Stimmen und fließende Gespräche; du kannst die Antwort jederzeit stoppen.\", \"title\": \"Sprachchat erneuert\", \"icon_key\": \"chat\"}, {\"body\": \"Bilder werden jetzt doppelt so schnell erstellt.\", \"title\": \"Schnellere Bildgenerierung\", \"icon_key\": \"image\"}, {\"body\": \"Unterstützung für koreanische und chinesische Oberfläche hinzugefügt.\", \"title\": \"Neue Sprachoptionen\", \"icon_key\": \"language\"}], \"en\": [{\"body\": \"More natural voices and uninterrupted conversation; stop the reply whenever you like.\", \"title\": \"Voice chat, refreshed\", \"icon_key\": \"chat\"}, {\"body\": \"Images are now generated twice as fast.\", \"title\": \"Faster image generation\", \"icon_key\": \"image\"}, {\"body\": \"Korean and Chinese interface support added.\", \"title\": \"New language options\", \"icon_key\": \"language\"}], \"es\": [{\"body\": \"Voces más naturales y conversación fluida; detén la respuesta cuando quieras.\", \"title\": \"Chat de voz renovado\", \"icon_key\": \"chat\"}, {\"body\": \"Las imágenes ahora se generan el doble de rápido.\", \"title\": \"Generación de imágenes más rápida\", \"icon_key\": \"image\"}, {\"body\": \"Se añadió compatibilidad con la interfaz en coreano y chino.\", \"title\": \"Nuevas opciones de idioma\", \"icon_key\": \"language\"}], \"fr\": [{\"body\": \"Des voix plus naturelles et une conversation fluide ; arrêtez la réponse à tout moment.\", \"title\": \"Chat vocal repensé\", \"icon_key\": \"chat\"}, {\"body\": \"Les images sont désormais générées deux fois plus vite.\", \"title\": \"Génération d\'images plus rapide\", \"icon_key\": \"image\"}, {\"body\": \"Prise en charge de l\'interface en coréen et en chinois ajoutée.\", \"title\": \"Nouvelles langues\", \"icon_key\": \"language\"}], \"hi\": [{\"body\": \"अधिक स्वाभाविक आवाज़ें और निर्बाध बातचीत; आप जवाब को कभी भी रोक सकते हैं।\", \"title\": \"वॉइस चैट नया हुआ\", \"icon_key\": \"chat\"}, {\"body\": \"छवियाँ अब दोगुनी तेज़ी से बनती हैं।\", \"title\": \"छवि निर्माण अब तेज़\", \"icon_key\": \"image\"}, {\"body\": \"कोरियाई और चीनी इंटरफ़ेस का समर्थन जोड़ा गया।\", \"title\": \"नई भाषा विकल्प\", \"icon_key\": \"language\"}], \"it\": [{\"body\": \"Voci più naturali e conversazione fluida; interrompi la risposta quando vuoi.\", \"title\": \"Chat vocale rinnovata\", \"icon_key\": \"chat\"}, {\"body\": \"Le immagini ora vengono generate il doppio più velocemente.\", \"title\": \"Generazione di immagini più veloce\", \"icon_key\": \"image\"}, {\"body\": \"Aggiunto il supporto per l\'interfaccia in coreano e cinese.\", \"title\": \"Nuove lingue\", \"icon_key\": \"language\"}], \"ja\": [{\"body\": \"より自然な音声と途切れない会話。返答はいつでも止められます。\", \"title\": \"音声チャットを刷新\", \"icon_key\": \"chat\"}, {\"body\": \"画像が2倍の速さで生成されます。\", \"title\": \"画像生成が高速に\", \"icon_key\": \"image\"}, {\"body\": \"韓国語と中国語のインターフェースに対応しました。\", \"title\": \"新しい言語オプション\", \"icon_key\": \"language\"}], \"ko\": [{\"body\": \"더 자연스러운 목소리와 끊김 없는 대화, 답변은 언제든 멈출 수 있어요.\", \"title\": \"음성 대화가 새로워졌어요\", \"icon_key\": \"chat\"}, {\"body\": \"이미지가 이제 두 배 빠르게 만들어집니다.\", \"title\": \"이미지 생성이 더 빨라졌어요\", \"icon_key\": \"image\"}, {\"body\": \"한국어와 중국어 인터페이스를 지원합니다.\", \"title\": \"새로운 언어 옵션\", \"icon_key\": \"language\"}], \"pt\": [{\"body\": \"Vozes mais naturais e conversa contínua; interrompa a resposta quando quiser.\", \"title\": \"Chat de voz renovado\", \"icon_key\": \"chat\"}, {\"body\": \"As imagens agora são geradas duas vezes mais rápido.\", \"title\": \"Geração de imagens mais rápida\", \"icon_key\": \"image\"}, {\"body\": \"Adicionado suporte à interface em coreano e chinês.\", \"title\": \"Novos idiomas\", \"icon_key\": \"language\"}], \"ru\": [{\"body\": \"Более естественные голоса и непрерывный разговор; ответ можно остановить в любой момент.\", \"title\": \"Голосовой чат обновлён\", \"icon_key\": \"chat\"}, {\"body\": \"Изображения теперь создаются вдвое быстрее.\", \"title\": \"Быстрее создание изображений\", \"icon_key\": \"image\"}, {\"body\": \"Добавлена поддержка корейского и китайского интерфейса.\", \"title\": \"Новые языки\", \"icon_key\": \"language\"}], \"tr\": [{\"body\": \"Daha doğal sesler ve kesintisiz konuşma; yanıtı istediğiniz an durdurabilirsiniz.\", \"title\": \"Sesli sohbet yenilendi\", \"icon_key\": \"chat\"}, {\"body\": \"Görseller artık iki kat daha hızlı hazırlanıyor.\", \"title\": \"Görsel üretimi daha hızlı\", \"icon_key\": \"image\"}, {\"body\": \"Korece ve Çince arayüz desteği eklendi.\", \"title\": \"Yeni dil seçenekleri\", \"icon_key\": \"language\"}], \"zh\": [{\"body\": \"声音更自然,对话不间断,随时可以停止回复。\", \"title\": \"语音聊天全新升级\", \"icon_key\": \"chat\"}, {\"body\": \"图像生成速度提升了一倍。\", \"title\": \"图像生成更快\", \"icon_key\": \"image\"}, {\"body\": \"新增韩语和中文界面支持。\", \"title\": \"新增语言选项\", \"icon_key\": \"language\"}]}','2026-12-10 05:18:36.025','2026-12-10 05:18:36.025');
/*!40000 ALTER TABLE `release_notes` ENABLE KEYS */;
DROP TABLE IF EXISTS `revenuecat_events`;
CREATE TABLE `revenuecat_events` (
  `id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `type` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `app_user_id` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `received_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `result` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

/*!40000 ALTER TABLE `revenuecat_events` DISABLE KEYS */;
/*!40000 ALTER TABLE `revenuecat_events` ENABLE KEYS */;
DROP TABLE IF EXISTS `schema_migrations`;
CREATE TABLE `schema_migrations` (
  `filename` varchar(191) NOT NULL,
  `checksum` char(16) NOT NULL,
  `applied_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`filename`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

/*!40000 ALTER TABLE `schema_migrations` DISABLE KEYS */;
INSERT INTO `schema_migrations` VALUES ('001_core.sql','31a3759eb6daefa5','2026-12-10 05:18:33.082'),('002_media.sql','a42f7f56cd2a50d7','2026-12-10 05:18:33.171'),('003_tasks.sql','62f60a22e7e3ed3e','2026-12-10 05:18:33.249'),('004_idempotency.sql','4ddefed3eb0b256d','2026-12-10 05:18:33.329'),('005_device_auth.sql','a13ae250b2022e22','2026-12-10 05:18:33.392'),('100_models.sql','2dd20d87fc2bd1fd','2026-12-10 05:18:33.459'),('110_wallet.sql','9eedc848bdf32ec6','2026-12-10 05:18:33.663'),('120_profile.sql','2367707a047986f4','2026-12-10 05:18:33.786'),('130_projects.sql','ec4cb9b376dece86','2026-12-10 05:18:34.185'),('140_files.sql','79a533b9f23d21bf','2026-12-10 05:18:34.300'),('150_assistants.sql','669710b43531f705','2026-12-10 05:18:34.502'),('160_chats.sql','9803f055ab303d59','2026-12-10 05:18:34.892'),('170_messages.sql','b73497543adfb25c','2026-12-10 05:18:34.990'),('180_compare.sql','56f224d263be0e85','2026-12-10 05:18:35.139'),('190_studio.sql','c89a146163c14007','2026-12-10 05:18:35.472'),('200_studio_docs.sql','07c0041ccbfa0a57','2026-12-10 05:18:35.540'),('210_missions.sql','00e3f664c8ecbac4','2026-12-10 05:18:35.707'),('240_content.sql','ce092e05e13370cd','2026-12-10 05:18:35.950'),('241_content_seed.sql','e372f6ba034e2296','2026-12-10 05:18:36.096'),('242_content_indexes.sql','58f3d0e8db9200b4','2026-12-10 05:18:36.265');
/*!40000 ALTER TABLE `schema_migrations` ENABLE KEYS */;
DROP TABLE IF EXISTS `tasks`;
CREATE TABLE `tasks` (
  `id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `user_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kind` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `status` enum('queued','running','done','failed') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'queued',
  `stage` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `progress` tinyint unsigned NOT NULL DEFAULT '0',
  `eta_s` int DEFAULT NULL,
  `input` json DEFAULT NULL,
  `result` json DEFAULT NULL,
  `error` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `attempts` tinyint unsigned NOT NULL DEFAULT '0',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `ix_tasks_user` (`user_id`,`created_at`),
  KEY `ix_tasks_recover` (`status`,`updated_at`),
  CONSTRAINT `fk_tasks_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

/*!40000 ALTER TABLE `tasks` DISABLE KEYS */;
/*!40000 ALTER TABLE `tasks` ENABLE KEYS */;
DROP TABLE IF EXISTS `token_ledger`;
CREATE TABLE `token_ledger` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `user_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `delta` int NOT NULL,
  `reason` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
  `ref_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `ix_token_ledger_1` (`user_id`,`created_at`),
  CONSTRAINT `fk_token_ledger_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

/*!40000 ALTER TABLE `token_ledger` DISABLE KEYS */;
/*!40000 ALTER TABLE `token_ledger` ENABLE KEYS */;
DROP TABLE IF EXISTS `token_wallets`;
CREATE TABLE `token_wallets` (
  `user_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `free_balance` int NOT NULL DEFAULT '0',
  `free_refilled_on` date DEFAULT NULL,
  `plan_balance` int NOT NULL DEFAULT '0',
  `plan_period_key` varchar(40) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `purchased_balance` int NOT NULL DEFAULT '0',
  `last_restore_at` datetime(3) DEFAULT NULL,
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`user_id`),
  CONSTRAINT `fk_token_wallets_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

/*!40000 ALTER TABLE `token_wallets` DISABLE KEYS */;
/*!40000 ALTER TABLE `token_wallets` ENABLE KEYS */;
DROP TABLE IF EXISTS `user_files`;
CREATE TABLE `user_files` (
  `id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `user_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kind` enum('image','pdf','word','excel','powerpoint','text','audio','video','other') COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL,
  `mime_type` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `size_bytes` int NOT NULL,
  `page_count` int DEFAULT NULL,
  `duration_ms` int DEFAULT NULL,
  `path` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `thumb_media_id` char(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `extracted_text` mediumtext COLLATE utf8mb4_unicode_ci,
  `text_done` tinyint(1) NOT NULL DEFAULT '1',
  `source` enum('upload','export','translation') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'upload',
  `project_id` char(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `ix_user_files_user` (`user_id`,`created_at`),
  KEY `ix_user_files_project` (`project_id`,`created_at`),
  KEY `fk_user_files_thumb_media_id` (`thumb_media_id`),
  CONSTRAINT `fk_user_files_thumb_media_id` FOREIGN KEY (`thumb_media_id`) REFERENCES `media` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_user_files_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

/*!40000 ALTER TABLE `user_files` DISABLE KEYS */;
/*!40000 ALTER TABLE `user_files` ENABLE KEYS */;
DROP TABLE IF EXISTS `user_interests`;
CREATE TABLE `user_interests` (
  `user_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `interest` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`user_id`,`interest`),
  CONSTRAINT `fk_user_interests_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

/*!40000 ALTER TABLE `user_interests` DISABLE KEYS */;
/*!40000 ALTER TABLE `user_interests` ENABLE KEYS */;
DROP TABLE IF EXISTS `user_profiles`;
CREATE TABLE `user_profiles` (
  `user_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `avatar_media_id` char(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `pending_email` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `invite_code` char(8) COLLATE utf8mb4_unicode_ci NOT NULL,
  `chat_count` int NOT NULL DEFAULT '0',
  `image_count` int NOT NULL DEFAULT '0',
  `assistant_count` int NOT NULL DEFAULT '0',
  `notif_enabled` tinyint(1) NOT NULL DEFAULT '1',
  `notif_reply_ready` tinyint(1) NOT NULL DEFAULT '1',
  `notif_image_done` tinyint(1) NOT NULL DEFAULT '1',
  `notif_low_tokens` tinyint(1) NOT NULL DEFAULT '1',
  `notif_news_campaigns` tinyint(1) NOT NULL DEFAULT '0',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`user_id`),
  UNIQUE KEY `uq_user_profiles_invite` (`invite_code`),
  KEY `fk_user_profiles_avatar_media_id` (`avatar_media_id`),
  CONSTRAINT `fk_user_profiles_avatar_media_id` FOREIGN KEY (`avatar_media_id`) REFERENCES `media` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_user_profiles_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

/*!40000 ALTER TABLE `user_profiles` DISABLE KEYS */;
/*!40000 ALTER TABLE `user_profiles` ENABLE KEYS */;
DROP TABLE IF EXISTS `users`;
CREATE TABLE `users` (
  `id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `firebase_uid` varchar(128) COLLATE utf8mb4_unicode_ci NOT NULL,
  `email` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `email_verified` tinyint(1) NOT NULL DEFAULT '0',
  `phone` varchar(32) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `display_name` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `photo_url` varchar(1000) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `auth_provider` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'unknown',
  `locale` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'tr',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `last_login_at` datetime(3) DEFAULT NULL,
  `deleted_at` datetime(3) DEFAULT NULL,
  `purge_after` datetime(3) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_firebase_uid` (`firebase_uid`),
  KEY `ix_users_purge` (`purge_after`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

/*!40000 ALTER TABLE `users` DISABLE KEYS */;
/*!40000 ALTER TABLE `users` ENABLE KEYS */;
DROP TABLE IF EXISTS `voices`;
CREATE TABLE `voices` (
  `id` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL,
  `i18n` json NOT NULL,
  `gender` enum('female','male','neutral') COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `preview_url` varchar(512) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `sort_order` int NOT NULL DEFAULT '0',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `ix_voices_sort` (`sort_order`,`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

/*!40000 ALTER TABLE `voices` DISABLE KEYS */;
INSERT INTO `voices` VALUES ('atlas','Atlas','{\"de\": {\"description\": \"Tief und ruhig\"}, \"en\": {\"description\": \"Deep and calm\"}, \"es\": {\"description\": \"Profunda y tranquila\"}, \"fr\": {\"description\": \"Grave et calme\"}, \"hi\": {\"description\": \"गहरी और शांत\"}, \"it\": {\"description\": \"Profonda e calma\"}, \"ja\": {\"description\": \"深く落ち着いた\"}, \"ko\": {\"description\": \"깊고 차분한\"}, \"pt\": {\"description\": \"Grave e calma\"}, \"ru\": {\"description\": \"Глубокий и спокойный\"}, \"tr\": {\"description\": \"Derin ve sakin\"}, \"zh\": {\"description\": \"低沉平静\"}}','male','https://cdn.getchaty.app/voices/atlas.mp3',20,'2026-12-10 05:18:36.060','2026-12-10 05:18:36.060'),('echo','Echo','{\"de\": {\"description\": \"Sanft und neutral\"}, \"en\": {\"description\": \"Soft and neutral\"}, \"es\": {\"description\": \"Suave y neutra\"}, \"fr\": {\"description\": \"Douce et neutre\"}, \"hi\": {\"description\": \"कोमल और तटस्थ\"}, \"it\": {\"description\": \"Morbida e neutra\"}, \"ja\": {\"description\": \"柔らかく中性的\"}, \"ko\": {\"description\": \"부드럽고 중립적인\"}, \"pt\": {\"description\": \"Suave e neutra\"}, \"ru\": {\"description\": \"Мягкий и нейтральный\"}, \"tr\": {\"description\": \"Yumuşak ve nötr\"}, \"zh\": {\"description\": \"柔和中性\"}}','neutral','https://cdn.getchaty.app/voices/echo.mp3',50,'2026-12-10 05:18:36.088','2026-12-10 05:18:36.088'),('lyra','Lyra','{\"de\": {\"description\": \"Energiegeladen und klar\"}, \"en\": {\"description\": \"Energetic and clear\"}, \"es\": {\"description\": \"Enérgica y clara\"}, \"fr\": {\"description\": \"Énergique et claire\"}, \"hi\": {\"description\": \"ऊर्जावान और स्पष्ट\"}, \"it\": {\"description\": \"Energica e chiara\"}, \"ja\": {\"description\": \"エネルギッシュで明瞭\"}, \"ko\": {\"description\": \"활기차고 또렷한\"}, \"pt\": {\"description\": \"Enérgica e clara\"}, \"ru\": {\"description\": \"Энергичный и чёткий\"}, \"tr\": {\"description\": \"Enerjik ve net\"}, \"zh\": {\"description\": \"活力清晰\"}}','female','https://cdn.getchaty.app/voices/lyra.mp3',30,'2026-12-10 05:18:36.077','2026-12-10 05:18:36.077'),('nova','Nova','{\"de\": {\"description\": \"Warm und herzlich\"}, \"en\": {\"description\": \"Warm and friendly\"}, \"es\": {\"description\": \"Cálida y cercana\"}, \"fr\": {\"description\": \"Chaleureuse et conviviale\"}, \"hi\": {\"description\": \"गर्मजोशी भरी और मिलनसार\"}, \"it\": {\"description\": \"Calda e amichevole\"}, \"ja\": {\"description\": \"温かく親しみやすい\"}, \"ko\": {\"description\": \"따뜻하고 친근한\"}, \"pt\": {\"description\": \"Calorosa e amigável\"}, \"ru\": {\"description\": \"Тёплый и дружелюбный\"}, \"tr\": {\"description\": \"Sıcak ve samimi\"}, \"zh\": {\"description\": \"温暖亲切\"}}','female','https://cdn.getchaty.app/voices/nova.mp3',10,'2026-12-10 05:18:36.051','2026-12-10 05:18:36.051'),('orion','Orion','{\"de\": {\"description\": \"Natürlich und entspannt\"}, \"en\": {\"description\": \"Natural and relaxed\"}, \"es\": {\"description\": \"Natural y relajada\"}, \"fr\": {\"description\": \"Naturelle et détendue\"}, \"hi\": {\"description\": \"स्वाभाविक और सहज\"}, \"it\": {\"description\": \"Naturale e rilassata\"}, \"ja\": {\"description\": \"自然でリラックス\"}, \"ko\": {\"description\": \"자연스럽고 편안한\"}, \"pt\": {\"description\": \"Natural e descontraída\"}, \"ru\": {\"description\": \"Естественный и расслабленный\"}, \"tr\": {\"description\": \"Doğal ve rahat\"}, \"zh\": {\"description\": \"自然放松\"}}','male','https://cdn.getchaty.app/voices/orion.mp3',40,'2026-12-10 05:18:36.081','2026-12-10 05:18:36.081');
/*!40000 ALTER TABLE `voices` ENABLE KEYS */;
DROP TABLE IF EXISTS `web_pages`;
CREATE TABLE `web_pages` (
  `id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `user_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `chat_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `url` varchar(1000) COLLATE utf8mb4_unicode_ci NOT NULL,
  `title` varchar(300) COLLATE utf8mb4_unicode_ci NOT NULL,
  `word_count` int NOT NULL,
  `content` mediumtext COLLATE utf8mb4_unicode_ci NOT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `ix_web_pages_user` (`user_id`,`created_at`),
  KEY `ix_web_pages_chat` (`chat_id`),
  CONSTRAINT `fk_web_pages_chat_id` FOREIGN KEY (`chat_id`) REFERENCES `chats` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_web_pages_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

/*!40000 ALTER TABLE `web_pages` DISABLE KEYS */;
/*!40000 ALTER TABLE `web_pages` ENABLE KEYS */;
