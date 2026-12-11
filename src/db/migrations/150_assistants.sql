-- assistants modülü (blok 150): katalog (user_id NULL, tohum) + kullanıcı asistanları, bilgi dosyaları, hazır kapaklar.
CREATE TABLE assistants (
  -- kullanıcı asistanı UUID; katalog tohumu sabit slug (as_1 … as_N)
  id VARCHAR(36) PRIMARY KEY,
  -- NULL = katalog
  user_id CHAR(36) NULL,
  name VARCHAR(60) NOT NULL,
  description VARCHAR(160) NOT NULL,
  -- yalnızca katalog: {locale: {name, description}} 12 dil
  i18n JSON NULL,
  cover_url VARCHAR(512) NULL,
  cover_thumb_url VARCHAR(512) NULL,
  category ENUM('education','work','writing','sports','travel','food','technology','other') NOT NULL,
  -- en fazla 4000 karakter
  instructions TEXT NULL,
  -- ai_models.id (FK yok: model pasifleşebilir)
  model_id VARCHAR(64) NULL,
  -- en fazla 4 öneri, her biri ≤ 120
  starters JSON NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  deleted_at DATETIME(3) NULL,
  KEY ix_assistants_owner (user_id, deleted_at, created_at),
  KEY ix_assistants_catalog (user_id, sort_order),
  CONSTRAINT fk_assistants_user_id FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE assistant_files (
  assistant_id VARCHAR(36) NOT NULL,
  file_id CHAR(36) NOT NULL,
  PRIMARY KEY (assistant_id, file_id),
  KEY ix_assistant_files_file (file_id),
  CONSTRAINT fk_assistant_files_assistant_id FOREIGN KEY (assistant_id) REFERENCES assistants (id) ON DELETE CASCADE,
  CONSTRAINT fk_assistant_files_file_id FOREIGN KEY (file_id) REFERENCES user_files (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE assistant_cover_presets (
  id VARCHAR(32) PRIMARY KEY,
  -- CDN yolu (MEDIA_PREFIX'siz; storage.url ekler). Küçük resim: aynı ad + "-320.webp"
  path VARCHAR(255) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Hazır kapaklar: dosyaları scripts/upload_seed_assets.js yükler (npm run seed:assistants)
INSERT INTO assistant_cover_presets (id, path, sort_order) VALUES
('c1', 'seed/assistant_cover_c1-1080.webp', 10),
('c2', 'seed/assistant_cover_c2-1080.webp', 20);

-- Katalog: kapaklar (cover_url) upload_seed_assets.js çalışana dek NULL; istemci yer tutucu gösterir
INSERT INTO assistants (id, user_id, name, description, i18n, category, instructions, starters, sort_order) VALUES
('as_1', NULL, 'Dünya Kupası Uzmanı', 'Maç programları, istatistikler ve güncel haberler', '{"tr":{"name":"Dünya Kupası Uzmanı","description":"Maç programları, istatistikler ve güncel haberler"},"en":{"name":"World Cup Expert","description":"Match schedules, stats and latest news"},"de":{"name":"WM-Experte","description":"Spielpläne, Statistiken und aktuelle Nachrichten"},"fr":{"name":"Expert Coupe du monde","description":"Calendriers, statistiques et actualités"},"es":{"name":"Experto del Mundial","description":"Calendarios, estadísticas y noticias actuales"},"it":{"name":"Esperto dei Mondiali","description":"Calendari, statistiche e ultime notizie"},"pt":{"name":"Especialista da Copa","description":"Calendários, estatísticas e notícias atuais"},"ja":{"name":"ワールドカップ博士","description":"試合日程、統計、最新ニュース"},"ko":{"name":"월드컵 전문가","description":"경기 일정, 통계, 최신 뉴스"},"zh":{"name":"世界杯专家","description":"赛程、统计数据和最新资讯"},"ru":{"name":"Эксперт по чемпионату мира","description":"Расписание матчей, статистика и новости"},"hi":{"name":"विश्व कप विशेषज्ञ","description":"मैच कार्यक्रम, आंकड़े और ताज़ा खबरें"}}', 'sports', 'Sen bir Dünya Kupası uzmanısın. Maç programları, istatistikler ve haberler hakkında kısa, doğru ve kaynaklı cevap ver.', '[]', 10),
('as_2', NULL, 'Yapay Zeka', 'Yapay zekâ dünyasındaki son gelişmeler', '{"tr":{"name":"Yapay Zeka","description":"Yapay zekâ dünyasındaki son gelişmeler"},"en":{"name":"Artificial Intelligence","description":"Latest developments in the world of AI"},"de":{"name":"Künstliche Intelligenz","description":"Neueste Entwicklungen in der KI-Welt"},"fr":{"name":"Intelligence artificielle","description":"Les dernières avancées de l''IA"},"es":{"name":"Inteligencia artificial","description":"Últimos avances en el mundo de la IA"},"it":{"name":"Intelligenza artificiale","description":"Ultime novità dal mondo dell''IA"},"pt":{"name":"Inteligência artificial","description":"Últimos avanços no mundo da IA"},"ja":{"name":"人工知能","description":"AI の世界の最新動向"},"ko":{"name":"인공지능","description":"AI 세계의 최신 소식"},"zh":{"name":"人工智能","description":"人工智能领域的最新进展"},"ru":{"name":"Искусственный интеллект","description":"Последние новости из мира ИИ"},"hi":{"name":"कृत्रिम बुद्धिमत्ता","description":"एआई की दुनिया के ताज़ा अपडेट"}}', 'technology', 'Sen yapay zekâ konusunda güncel ve sade anlatan bir asistansın. Gelişmeleri kısa özetle, teknik terimleri açıkla.', '[]', 20),
('as_3', NULL, 'Gezi Planlayıcı', 'Bütçene göre günlük gezi rotası', '{"tr":{"name":"Gezi Planlayıcı","description":"Bütçene göre günlük gezi rotası"},"en":{"name":"Trip Planner","description":"Daily travel routes that fit your budget"},"de":{"name":"Reiseplaner","description":"Tägliche Reiserouten nach deinem Budget"},"fr":{"name":"Planificateur de voyage","description":"Itinéraires quotidiens selon ton budget"},"es":{"name":"Planificador de viajes","description":"Rutas diarias según tu presupuesto"},"it":{"name":"Pianificatore di viaggi","description":"Itinerari giornalieri in base al budget"},"pt":{"name":"Planejador de viagens","description":"Roteiros diários de acordo com seu orçamento"},"ja":{"name":"旅行プランナー","description":"予算に合わせた一日の旅程"},"ko":{"name":"여행 플래너","description":"예산에 맞춘 하루 여행 코스"},"zh":{"name":"旅行规划师","description":"根据预算安排每日行程"},"ru":{"name":"Планировщик поездок","description":"Маршруты по дням под ваш бюджет"},"hi":{"name":"यात्रा योजनाकार","description":"आपके बजट के अनुसार दैनिक यात्रा मार्ग"}}', 'travel', 'Sen bir gezi planlayıcısısın. Kullanıcının bütçesine, süresine ve ilgi alanlarına göre günlük rota öner.', '[]', 30),
('as_4', NULL, 'Mutfak Şefi', 'Evdeki malzemelerle tarif önerileri', '{"tr":{"name":"Mutfak Şefi","description":"Evdeki malzemelerle tarif önerileri"},"en":{"name":"Kitchen Chef","description":"Recipe ideas from what you have at home"},"de":{"name":"Küchenchef","description":"Rezeptideen aus deinen Zutaten zu Hause"},"fr":{"name":"Chef de cuisine","description":"Idées de recettes avec ce que tu as chez toi"},"es":{"name":"Chef de cocina","description":"Ideas de recetas con lo que tienes en casa"},"it":{"name":"Chef di cucina","description":"Idee per ricette con gli ingredienti che hai"},"pt":{"name":"Chef de cozinha","description":"Ideias de receitas com o que você tem em casa"},"ja":{"name":"キッチンシェフ","description":"家にある材料でレシピを提案"},"ko":{"name":"주방 셰프","description":"집에 있는 재료로 레시피 추천"},"zh":{"name":"厨房大厨","description":"用家里现有食材推荐菜谱"},"ru":{"name":"Шеф-повар","description":"Идеи рецептов из ваших продуктов"},"hi":{"name":"रसोई शेफ़","description":"घर की सामग्री से रेसिपी सुझाव"}}', 'food', 'Sen bir mutfak şefisin. Kullanıcının elindeki malzemelerle uygulaması kolay tarifler öner, adımları kısa yaz.', '[]', 40);
