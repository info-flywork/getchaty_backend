'use strict';

const { z } = require('zod');

// Yanıt şemaları Flutter mock JSON'unun BİREBİR karşılığı (assets/mock/*.json).

// GET /content/faq — mock: assets/mock/faq.json
const GetContentFaqResponse = z.object({
  items: z.array(z.object({ id: z.string(), question: z.string(), answer: z.string() })),
});

// GET /content/apps — mock: assets/mock/apps.json
const ListContentAppsResponse = z.object({
  items: z.array(
    z.object({ id: z.string(), name: z.string(), tagline: z.string(), icon_url: z.string(), store_url: z.string() }),
  ),
});

// GET /content/release-notes — mock: assets/mock/release_notes.json
const ListContentReleaseNotesResponse = z.object({
  items: z.array(
    z.object({
      version: z.string(),
      released_at: z.string(),
      is_current: z.boolean(),
      highlights: z.array(z.object({ title: z.string(), body: z.string(), icon_key: z.string() })),
    }),
  ),
  next_cursor: z.string().nullable(),
});

// GET /voices — mock: assets/mock/voices.json
const ListVoicesResponse = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      description: z.string(),
      gender: z.enum(['female', 'male', 'neutral']).nullable(),
      preview_url: z.string().nullable(),
    }),
  ),
  next_cursor: z.string().nullable(),
});

// POST /voices/speech — seçili sesle okunuş (Pro). Uzun cevaplar kısaltılarak gelir.
const CreateSpeechBody = z
  .object({
    voice_id: z.string().regex(/^[a-z0-9_]{2,24}$/),
    text: z.string().trim().min(1).max(2500),
  })
  .strict();
const CreateSpeechResponse = z.object({ url: z.string() });

// Sesli sohbet: kullanıcının ses kaydı (m4a, base64) → metin
const TranscribeBody = z
  .object({
    audio_base64: z.string().min(16).max(1_000_000),
    language: z.string().regex(/^[a-z]{2}$/).optional(),
  })
  .strict();
const TranscribeResponse = z.object({ text: z.string() });

// kind: destek (bug / idea / other) ya da değerlendirme (rating_1 … rating_5); rating_* dışında metin ≥ 3 karakter
const CreateFeedbackBody = z
  .object({
    kind: z.string().trim().regex(/^[a-z_0-9]{2,24}$/),
    text: z.string().trim().max(4000),
    screenshot_media_id: z.string().uuid().nullable().optional(),
  })
  .strict()
  .refine((b) => b.kind.startsWith('rating_') || b.text.length >= 3, { message: 'Metin en az 3 karakter olmalı', path: ['text'] });

module.exports = { GetContentFaqResponse, ListContentAppsResponse, ListContentReleaseNotesResponse, ListVoicesResponse, CreateFeedbackBody, CreateSpeechBody, CreateSpeechResponse, TranscribeBody, TranscribeResponse };
