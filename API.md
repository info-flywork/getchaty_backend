# Getchaty API

Adres: https://getchaty.fly-work.com · PM2 portu: 3103

## Modüller

- **models** — Yapay zekâ model kataloğu (GET /models) ve tüm modüllerin kullandığı yapay zekâ geçidi: deps.models.chat() (OpenRouter — metin, görsel girdi, web araması), deps.models.image() (OpenRouter görsel modeli), deps.models.video() (fal.ai), deps.models.transcribe() (ses eki → metin). Anahtar yoksa 503 AI_NOT_CONFIGURED.
- **wallet** — Token ekonomisi ve uygulamanın satın alma uçları: bakiye (ücretsiz günlük + Pro aylık + satın alınan), harcama / iade defteri, ürün kataloğu, satın alma / geri yükleme (şablonun RevenueCat senkronunu çağırır).
- **profile** — Uygulamanın /me uçları: profil (ad, avatar, dil, bekleyen e-posta), giriş yöntemleri, ilgi alanları, bildirim tercihleri, sayaçlar (sohbet / görsel / asistan — satırda), davet bağlantısı, hesap silme.
- **projects** — Projeler (sohbet / görsel / dosya klasörü): oluştur, yeniden adlandır, sil, dosya ekle. item_count satırda.
- **files** — Belge / ses dosyası yükleme (PDF, Word, Excel, PowerPoint, metin, m4a): şablonun POST /media'sı yalnızca görsel kabul ettiği için ayrı uç. Bunny CDN'de uygulama klasörü (deps.storage), metin çıkarımı (analiz / çeviri / sohbet eki).
- **assistants** — Asistanlar: herkese açık katalog (tohum) + kullanıcının kendi asistanları; kapak seçenekleri, yapay zekâ kapak üretimi, kaydetmeden deneme, oluşturma (Pro).
- **chats** — Sohbetler: liste, oluştur, detay, yeniden adlandır / model değiştir, sohbet ayarları, kütüphaneye kaydet, sil, hepsini sil.
- **messages** — Sohbet mesajları ve yanıt üretimi (senkron, OpenRouter), yeniden üretme, akıllı dönüştürme, beğeni, sohbet dışa aktarma.
- **compare** — Model karşılaştırma: aynı soruyu 2–4 modele paralel sor, model ekle, beğeni, seçilen modelle sohbete devam.
- **studio** — AI Studio görsel araçları: görsel üret, görsel dönüştür (stil), video üret, istem iyileştir; üretilen medyanın detayı, kütüphaneye kaydetme, işi iptal. Uzun işler şablonun iş kuyruğunda (BE-29).
- **studio_docs** — AI Studio metin araçları: dosya analizi, dosya çevirisi, YouTube önizleme + özet, web sayfasıyla sohbet. Sonuçlar yeni bir sohbet olarak açılır (karar D-002): iş sonucu { chat_id }.
- **missions** — AI Görevler: şablonlar (tohum), görevi başlat (çok adımlı yapay zekâ işi, kuyrukta), ilerleme, durdur, raporu kaydet.
- **library** — Kütüphane: projeler + son üretilen medya + geçmiş tek ekranda, arama, proje detayı. Kendi tablosu yok; chats / studio / files / projects servislerini toplu sorgularla birleştirir.
- **sharing** — Paylaşım bağlantıları: sohbet / proje için salt okunur herkese açık sayfa (GET /s/:token, sunucu HTML).
- **content** — Sabit içerik: SSS, FlyWork uygulamaları, sürüm notları, ses listesi; geri bildirim / değerlendirme gönderme.
- **home** — Ekran uçları (E1): uygulama açılışı (GET /me/bootstrap) ve ana ekran (GET /home) tek istekte.
- **session** — Uygulamanın kendi giriş / çıkış uçları (sözleşme: POST /auth/apple, /auth/google, /auth/logout) — şablonun Firebase doğrulaması ve deps.users.syncFromToken üzerine ince sarmalayıcı; ayrı tablo yok. Şablonun 'auth' modülüyle (POST /auth/sync, /account) çakışmaz: modül adı 'session', yollar farklı.

## Gerekli ek değişkenler

- `OPENROUTER_API_KEY` — **ortak ayarlarda yok** (özellik 503 döner) (models, messages, compare, assistants, studio, studio_docs, missions)
- `FAL_KEY` — **ortak ayarlarda yok** (özellik 503 döner) (studio)
- `MEDIA_DRIVER` — ortak ayarlardan (files, studio, assistants)
- `BUNNY_STORAGE_ZONE` — ortak ayarlardan (files, studio, assistants)
- `BUNNY_STORAGE_HOST` — ortak ayarlardan (files, studio, assistants)
- `BUNNY_STORAGE_PASSWORD` — ortak ayarlardan (files, studio, assistants)
- `MEDIA_PUBLIC_URL` — ortak ayarlardan (files, studio, assistants)
- `MEDIA_PREFIX` — ortak ayarlardan (files, studio, assistants)

## İstemcide (backend yok)

- Sohbet / ses / dokunsal / araç tercihleri (ChatPreferences, VoicePreferences, HapticPreferences, ToolPreferences) — SharedPreferences (cihaza özgü ayar; sunucu gerektirmez). Yanıt dili / uzunluğu mesaj isteğinin tools alanıyla sunucuya taşınır.
- Sesli sohbet: konuşma tanıma (speech_to_text) ve ses sentezi (flutter_tts) cihazda; sunucu yalnızca metin mesajını işler (POST /chats/:id/messages).
- Bildirimler yerel (spec.push = local): "yanıt hazır", "görsel bitti", "token azaldı" hatırlatmaları flutter_local_notifications ile, iş durumu (GET /jobs/:id) bitince istemci tetikler. Sunucu push göndermez.
- Görev raporu PDF (MissionRunPdfTapped), kopyala / paylaş, medya indirme — cihazda.
- Onboarding tamamlandı bayrağı, uygulama dili seçimi (ayrıca PATCH /me language ile sunucuya), arama filtreleri — cihazda.
- Hukuki metinler (legal_document) uygulama içinde statik.

## Uçlar

| Yöntem | Yol | Giriş | Açıklama |
|---|---|---|---|
| GET | `/health` | — | Uygulama ve veritabanı ayakta mı (izleme / PM2 kontrolü) |
| POST | `/auth/sync` | — | Firebase girişinden sonra çağrılır: kullanıcıyı oluşturur / günceller (silme bekleme süresindeyse geri getirir) |
| GET | `/account` | 🔒 | Giriş yapmış kullanıcı |
| PATCH | `/account` | 🔒 | Kullanıcı bilgilerini güncelle |
| DELETE | `/account` | 🔒 | Hesabı sil (geri alınamaz; bekleme süresi ayarlıysa o süre içinde tekrar girişle iptal edilir) |
| GET | `/me/entitlements` | 🔒 | Aktif abonelikler (premium durumu sunucudan) |
| POST | `/billing/sync` | 🔒 | Satın almadan hemen sonra çağrılır: durum RevenueCat'ten doğrulanıp yazılır (istemcinin söylediğine güvenilmez) |
| POST | `/billing/revenuecat/webhook` | — | RevenueCat webhook (Authorization: REVENUECAT_WEBHOOK_AUTH) |
| POST | `/media` | 🔒 | Görsel yükle (multipart: file, kind?) — 1080 px + 320 px WebP, CDN adresleri, blurhash |
| DELETE | `/media/{id}` | 🔒 | Yüklediğim görseli sil (CDN dahil) |
| GET | `/media/{id}` | 🔒 | Üretilen medya detayı (GeneratedMedia): sahiplik (user_id), silinmişse 404. url / thumb_ur |
| GET | `/jobs/{id}` | 🔒 | Uzun işin durumu: aşama, ilerleme, tahmini süre, sonuç |
| GET | `/assistants` | 🔒 | Kendi asistanlarım (yeni önce) + katalog (kullanıcının dilinde) |
| POST | `/assistants` | 🔒 | Pro: asistan oluştur (kullanıcı başına en fazla 50) |
| GET | `/assistants/covers` | 🔒 | Hazır kapak adresleri (herkes için aynı) |
| POST | `/assistants/covers/generate` | 🔒 | Pro: yapay zekâ ile kapak görseli üret (2 token) |
| POST | `/assistants/test` | 🔒 | Pro: taslak asistanı kaydetmeden dene (tek soru, tek cevap) |
| GET | `/chats` | 🔒 | Sohbetlerim (son mesaj önce, imleçli sayfalama) |
| POST | `/chats` | 🔒 | Boş sohbet oluştur (model etkin ve kullanılabilir olmalı) |
| DELETE | `/chats` | 🔒 | Bütün sohbetleri sil (geçmişi temizle) |
| GET | `/chats/{id}` | 🔒 | Tek sohbet |
| PATCH | `/chats/{id}` | 🔒 | Sohbeti yeniden adlandır / modelini değiştir |
| DELETE | `/chats/{id}` | 🔒 | Sohbeti sil (yumuşak silme, paylaşım kapanır) |
| PATCH | `/chats/{id}/settings` | 🔒 | Sohbete özel ayarlar (uzunluk, ton, yazı boyutu) |
| POST | `/chats/{id}/save` | 🔒 | Sohbeti kütüphaneye kaydet (idempotent) |
| POST | `/compare` | 🔒 | Aynı soruyu 2–4 modele paralel sor (ücret toplu, başarısız model iade) |
| POST | `/compare/{id}/answers` | 🔒 | Karşılaştırmaya model ekle (en çok 4) |
| POST | `/compare/{id}/continue` | 🔒 | Seçilen modelle sohbete devam |
| PATCH | `/compare/{id}/answers/{modelId}/feedback` | 🔒 | Yanıta beğeni / beğenmeme |
| GET | `/content/faq` | 🔒 | SSS sort_order ASC, user.locale (yoksa en, tr). { items }. wrap('faq:<locale>', 300). |
| GET | `/content/apps` | 🔒 | Diğer FlyWork uygulamaları { items: [{ id, name, tagline, icon_url, store_url }] } — store |
| GET | `/content/release-notes` | 🔒 | Sürüm notları released_at DESC, en yeni is_current true; highlights user.locale. { items,  |
| GET | `/voices` | 🔒 | Sesli sohbet sesleri { items: [{ id, name, description, gender, preview_url }], next_curso |
| POST | `/feedback` | 🔒 | kind ^[a-z_0-9]{2,24}$ (destek: bug / idea / other; değerlendirme: rating_1 … rating_5), t |
| POST | `/files` | 🔒 | Belge / ses yükle (multipart: file, kind?) — içerikten tür tespiti, metin çıkarımı, CDN |
| GET | `/me/bootstrap` | 🔒 | Açılış: profil + plan + haklar + yapılandırma tek istekte |
| GET | `/home` | 🔒 | Ana ekran: modeller, asistanlar, son sohbetler, görev şablonları tek istekte |
| GET | `/library` | 🔒 | Kütüphane: projeler, son medya, geçmiş |
| GET | `/library/search` | 🔒 | Kütüphanede ara (proje / sohbet / medya) |
| GET | `/projects/{id}` | 🔒 | Proje detayı: sohbetler, medya, dosyalar |
| PATCH | `/projects/{id}` | 🔒 | Yeniden adlandır (name 1–80). Sahiplik sorguda (user_id), değilse 404 NOT_FOUND. Cevap: Pr |
| DELETE | `/projects/{id}` | 🔒 | Yumuşak silme (deleted_at). İçindeki sohbet / medya / dosyaların project_id'si NULL yapılı |
| GET | `/chats/{id}/messages` | 🔒 | Sohbetin mesajları created_at ASC (en yeni sayfa önce: imleçle geriye — cursor = created_a |
| POST | `/chats/{id}/messages` | 🔒 | Yanıt üret (SENKRON — sözleşme cevabı yanıt mesajıdır): 1) sohbet sahipliği; model = chat. |
| POST | `/chats/{id}/messages/{messageId}/regenerate` | 🔒 | messageId sohbetin bir assistant mesajı olmalı (değilse 404). Aynı bağlamla (o mesajdan ön |
| POST | `/chats/{id}/messages/{messageId}/transform` | 🔒 | Akıllı aksiyon: action improve|shorten|expand|translate|change_tone|bulletize (SmartAction |
| PATCH | `/chats/{id}/messages/{messageId}/feedback` | 🔒 | feedback none|liked|disliked → yalnızca assistant mesajı (değilse 422 NOT_ASSISTANT_MESSAG |
| POST | `/chats/export` | 🔒 | Kullanıcının bütün (silinmemiş) sohbetlerini ve mesajlarını JSON olarak dışa aktarır: sohb |
| GET | `/missions/templates` | 🔒 | Etkin şablonlar sort_order ASC; title / description user.locale; step_count = steps uzunlu |
| POST | `/missions` | 🔒 | template_id (etkin; değilse 404), goal 3–2000, media_id ? (requires_file şablonda zorunlu  |
| GET | `/missions/{id}` | 🔒 | MissionRun (sahiplik; değilse 404). title şablondan (user.locale). İstemci tamamlanana kad |
| POST | `/missions/{id}/stop` | 🔒 | Çalışan görevi durdur: status cancelled, tasks satırı failed/CANCELLED (studio'daki ile ay |
| POST | `/missions/{id}/save` | 🔒 | Raporu kaydet: is_saved = 1 (yalnızca completed → değilse 409 NOT_COMPLETED). Cevap null. |
| GET | `/models` | 🔒 | Etkin yapay zekâ modelleri (katalog küçük: sayfalama yok, next_cursor: null) |
| GET | `/me` | 🔒 | Profile: id = users.id; name = users.display_name (boşsa ""); email = users.email (anonim  |
| PATCH | `/me` | 🔒 | Kısmi güncelleme (en az bir alan): name 1–60 (trim) → users.display_name; language ∈ spec. |
| DELETE | `/me` | 🔒 | Hesap silme: deps.account.requestDeletion(user) (BE-5) — veri şablonun purge akışıyla sili |
| POST | `/me/sign-in-methods` | 🔒 | Hesap bağlama istemcide yapılır (Firebase linkWithCredential — Apple / Google). Bu uç bağl |
| GET | `/me/notification-preferences` | 🔒 | user_profiles.notif_* → { enabled, reply_ready, image_done, low_tokens, news_campaigns }.  |
| PATCH | `/me/notification-preferences` | 🔒 | Kısmi güncelleme (5 boolean, en az biri) → güncel tercih nesnesinin tamamı. |
| POST | `/me/interests` | 🔒 | Onboarding ilgi alanları: interests (0–12 öğe, her biri ^[a-z_]{2,32}$) — kullanıcının lis |
| POST | `/projects` | 🔒 | Yeni proje (name 1–80, trim). Kullanıcı başına en fazla 200 etkin proje → 409 LIMIT_REACHE |
| POST | `/projects/{id}/files` | 🔒 | Yüklenmiş dosyayı (POST /files ya da görselse POST /media kimliği) projeye bağlar: media_i |
| POST | `/auth/apple` | — | Apple ile giriş: Firebase ID token doğrulanır, kullanıcı oluşturulur / güncellenir |
| POST | `/auth/google` | — | Google ile giriş: Firebase ID token doğrulanır, kullanıcı oluşturulur / güncellenir |
| POST | `/auth/logout` | 🔒 | Çıkış (sunucuda oturum yok: veri yazmaz; asıl çıkış istemcide) |
| POST | `/chats/{id}/share` | 🔒 | Sohbet için paylaşım adresi üret (tekrar çağrı aynı adres) |
| POST | `/projects/{id}/share` | 🔒 | Proje için paylaşım adresi üret (tekrar çağrı aynı adres) |
| GET | `/s/{token}` | — | Herkese açık salt okunur paylaşım sayfası (sunucu HTML, public-short önbellek) |
| POST | `/studio/images` | 🔒 | prompt 3–2000, aspect_ratio 1:1|9:16|16:9|4:5, reference_media_id ? (deps.media.owned → 40 |
| POST | `/studio/transforms` | 🔒 | media_id (kullanıcının görseli, deps.media.owned), style photoreal|anime|3d|cartoon|pixel| |
| POST | `/studio/videos` | 🔒 | prompt 3–2000, duration_sec ∈ video_state.dart'taki seçenekler (5 | 10 — sunucu sabit list |
| POST | `/studio/prompts/enhance` | 🔒 | prompt 1–2000, tool image_generator|video_generator|image_transformer (StudioTool snake_ca |
| POST | `/media/{id}/save` | 🔒 | Üretilen medyayı kütüphaneye kaydet: is_saved = 1 (idempotent). Cevap null. |
| POST | `/jobs/{id}/cancel` | 🔒 | Kullanıcının kuyruktaki / çalışan stüdyo işini iptal: tasks satırı (user_id = ?, status IN |
| POST | `/studio/file-analyses` | 🔒 | Dosyayı soruyla analiz et (iş kuyruğu; sonuç yeni sohbet) |
| POST | `/studio/file-translations` | 🔒 | Belgeyi çevir (iş kuyruğu; sonuç yeni sohbet + çeviri dosyası) |
| GET | `/studio/youtube/preview` | 🔒 | YouTube bağlantısı önizlemesi (başlık, kanal, süre, kapak) |
| POST | `/studio/youtube-summaries` | 🔒 | YouTube videosunu özetle (iş kuyruğu; sonuç yeni sohbet) |
| POST | `/studio/web-pages` | 🔒 | Web sayfasını oku ve sohbet aç (ücretsiz) |
| POST | `/studio/web-pages/{id}/ask` | 🔒 | Okunan web sayfasına soru sor (yanıt sohbete yazılır) |
| GET | `/me/billing` | 🔒 | BillingOverview: plan = premium entitlement etkinse "pro" değilse "free" (deps.entitlement |
| GET | `/billing/products` | 🔒 | Etkin ürünler sort_order ASC: yıllık, aylık, 100 / 500 / 1500 token. title user.locale. pr |
| POST | `/billing/purchases` | 🔒 | RevenueCat SDK satın almayı bitirdikten sonra çağrılır. product_id billing_products'ta yok |
| POST | `/billing/restore` | 🔒 | Geri yükle: syncFromRevenueCat(user), cüzdanda last_restore_at = NOW(3) → güncel BillingOv |

Ayrıntılı şema: `openapi.json` · kurulum: `README.md`
