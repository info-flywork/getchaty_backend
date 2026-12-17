'use strict';

const { z } = require('zod');

/** Sunucu sabit listeleri (Flutter seçenekleriyle aynı) */
const TONES = ['formal', 'natural', 'technical'];
const SUMMARY_TYPES = ['short', 'bullets', 'detailed'];

/** ISO 639-1 (iki harf) */
const Lang = z.string().trim().toLowerCase().regex(/^[a-z]{2}$/);

const CreateStudioFileAnalysesBody = z
  .object({
    media_id: z.string().uuid(),
    question: z.string().trim().min(1).max(2000),
  })
  .strict();

/** İş kartı (StudioJob) — mock: studio_job_file_analysis / file_translation / youtube */
const StudioJob = z.object({
  task_id: z.string(),
  status: z.string(),
  eta_s: z.number().int().nullable(),
  tool: z.string(),
  token_cost: z.number().int(),
  prompt: z.string(),
});
const CreateStudioFileAnalysesResponse = StudioJob;

const CreateStudioFileTranslationsBody = z
  .object({
    media_id: z.string().uuid(),
    source: z.union([z.literal('auto'), Lang]),
    target: Lang,
    tone: z.enum(/** @type {[string, ...string[]]} */ (TONES)),
  })
  .strict();
const CreateStudioFileTranslationsResponse = StudioJob;

const GetStudioYoutubePreviewQuery = z.object({
  url: z.string().trim().min(1).max(300),
});

// GET /studio/youtube/preview — mock: assets/mock/studio_youtube_preview.json
const GetStudioYoutubePreviewResponse = z.object({
  url: z.string(),
  title: z.string(),
  channel: z.string(),
  duration_sec: z.number().int(),
  thumb_url: z.string(),
});

const CreateStudioYoutubeSummariesBody = z
  .object({
    url: z.string().trim().min(1).max(300),
    type: z.enum(/** @type {[string, ...string[]]} */ (SUMMARY_TYPES)),
    language: z.union([z.literal('app'), z.literal('video'), Lang]),
    // Altyazıyı telefon alır (YouTube sunucu IP'lerini engelliyor); yoksa sunucu dener
    transcript: z.string().max(120_000).optional(),
    transcript_lang: z.string().regex(/^[A-Za-z-]{2,10}$/).optional(),
    // Telefonun aldığı video başlığı: sunucu YouTube'a ulaşamazsa kullanılır
    title: z.string().trim().min(1).max(200).optional(),
  })
  .strict();
const CreateStudioYoutubeSummariesResponse = StudioJob;

const CreateStudioWebPagesBody = z
  .object({
    url: z.string().trim().min(1).max(1000),
  })
  .strict();

// POST /studio/web-pages — mock: assets/mock/studio_web_page.json
const CreateStudioWebPagesResponse = z.object({
  id: z.string(),
  url: z.string(),
  title: z.string(),
  word_count: z.number().int(),
  chat_id: z.string(),
});

const CreateStudioWebPagesAskParams = z.object({ id: z.string().min(1).max(64) });

const CreateStudioWebPagesAskBody = z
  .object({
    question: z.string().trim().min(1).max(2000),
  })
  .strict();

/** Sohbet eki (FileItem) — messages modülündeki şekille aynı */
const FileItem = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.string(),
  size_bytes: z.number().int(),
  page_count: z.number().int().nullable(),
  duration_ms: z.number().int().nullable(),
  url: z.string(),
  thumb_url: z.string().nullable(),
  mime_type: z.string(),
  media_id: z.string(),
  width: z.number().int(),
  height: z.number().int(),
  blurhash: z.string().nullable(),
});

// POST /studio/web-pages/:id/ask — mock: assets/mock/studio_web_page_ask.json (ChatMessage)
const CreateStudioWebPagesAskResponse = z.object({
  id: z.string(),
  chat_id: z.string(),
  role: z.string(),
  content: z.string(),
  model_id: z.string().nullable(),
  model_name: z.string().nullable(),
  created_at: z.string(),
  status: z.string(),
  feedback: z.string(),
  attachments: z.array(FileItem),
  web_search: z.boolean(),
  source_label: z.string().nullable(),
  client_id: z.string().nullable(),
});

module.exports = { TONES, SUMMARY_TYPES, CreateStudioFileAnalysesBody, CreateStudioFileAnalysesResponse, CreateStudioFileTranslationsBody, CreateStudioFileTranslationsResponse, GetStudioYoutubePreviewQuery, GetStudioYoutubePreviewResponse, CreateStudioYoutubeSummariesBody, CreateStudioYoutubeSummariesResponse, CreateStudioWebPagesBody, CreateStudioWebPagesResponse, CreateStudioWebPagesAskParams, CreateStudioWebPagesAskBody, CreateStudioWebPagesAskResponse };
