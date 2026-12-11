'use strict';

const { z } = require('zod');
const { FileItem } = require('../files/schemas');

const CATEGORIES = /** @type {const} */ (['education', 'work', 'writing', 'sports', 'travel', 'food', 'technology', 'other']);

/** Asistan (Flutter: Assistant.toJson) — liste ve oluşturma yanıtında aynı şekil */
const Assistant = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  cover_url: z.string().nullable(),
  cover_thumb_url: z.string().nullable(),
  category: z.enum(CATEGORIES),
  is_mine: z.boolean(),
  instructions: z.string().nullable(),
  model_id: z.string().nullable(),
  model_name: z.string().nullable(),
  starters: z.array(z.string()),
  knowledge_files: z.array(FileItem),
});

// GET /assistants — mock: assets/mock/assistants.json (next_cursor: kullanıcı başına ≤ 50 sınırı → hep null)
const ListAssistantsResponse = z.object({
  items: z.array(Assistant),
  next_cursor: z.string().nullable(),
});

// GET /assistants/covers — mock: assets/mock/assistant_covers.json
const ListAssistantsCoversResponse = z.object({
  items: z.array(z.string()),
});

const CreateAssistantsCoversGenerateBody = z
  .object({
    name: z.string().trim().min(1).max(60),
    description: z.string().trim().max(160).default(''),
  })
  .strict();

// POST /assistants/covers/generate — mock: assets/mock/assistant_cover_generated.json (+ thumb_url, media_id)
const CreateAssistantsCoversGenerateResponse = z.object({
  url: z.string(),
  thumb_url: z.string(),
  media_id: z.string(),
});

/** Bilgi dosyası: istemci FileItem'ın tamamını gönderir, yalnızca media_id okunur (diğer alanlar yok sayılır) */
const KnowledgeFileRef = z.object({ media_id: z.string().min(1).max(64) });

/** Taslak (Assistant şekli): yalnızca ad, açıklama, talimat, model, bilgi dosyaları kullanılır — gerisi yok sayılır */
const Draft = z.object({
  name: z.string().trim().max(60).default(''),
  description: z.string().trim().max(160).default(''),
  instructions: z.string().max(4000).nullish(),
  model_id: z.string().max(64).nullish(),
  knowledge_files: z.array(KnowledgeFileRef).max(5).default([]),
});

const CreateAssistantsTestBody = z
  .object({
    draft: Draft,
    question: z.string().trim().min(1).max(2000),
  })
  .strict();

// POST /assistants/test — mock: assets/mock/chat_reply.json (ChatMessage)
const CreateAssistantsTestResponse = z.object({
  id: z.string(),
  chat_id: z.string(),
  role: z.string(),
  content: z.string(),
  model_id: z.string(),
  model_name: z.string(),
  created_at: z.string(),
  status: z.string(),
  feedback: z.string(),
  attachments: z.array(z.never()),
  web_search: z.boolean(),
  source_label: z.string().nullable(),
  client_id: z.string().nullable(),
});

// POST /assistants — gövde Assistant.toJson(); id / is_mine / model_name / cover_thumb_url yok sayılır, başka alan 422
const CreateAssistantsBody = z
  .object({
    id: z.string().max(64).optional(),
    is_mine: z.boolean().optional(),
    model_name: z.string().max(80).nullish(),
    cover_thumb_url: z.string().max(512).nullish(),
    name: z.string().trim().min(1).max(60),
    description: z.string().trim().max(160).default(''),
    category: z.enum(CATEGORIES),
    cover_url: z.string().max(512).nullish(),
    instructions: z.string().max(4000).nullish(),
    model_id: z.string().max(64).nullish(),
    starters: z.array(z.string().trim().min(1).max(120)).max(4).default([]),
    knowledge_files: z.array(KnowledgeFileRef).max(5).default([]),
  })
  .strict();

// POST /assistants — mock: assets/mock/assistant_created.json
const CreateAssistantsResponse = Assistant;

module.exports = { ListAssistantsResponse, ListAssistantsCoversResponse, CreateAssistantsCoversGenerateBody, CreateAssistantsCoversGenerateResponse, CreateAssistantsTestBody, CreateAssistantsTestResponse, CreateAssistantsBody, CreateAssistantsResponse };
