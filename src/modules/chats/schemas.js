'use strict';

const { z } = require('zod');

// Yanıt şemaları Flutter mock JSON'unun (chats.json / chat.json) birebir karşılığı.
const RESPONSE_LENGTHS = /** @type {const} */ (['short', 'balanced', 'detailed']);
const TONES = /** @type {const} */ (['standard', 'friendly', 'professional', 'creative']);
const FONT_SIZES = /** @type {const} */ (['small', 'medium', 'large']);

const ChatSettings = z.object({
  response_length: z.enum(RESPONSE_LENGTHS),
  tone: z.enum(TONES),
  font_size: z.enum(FONT_SIZES),
});

const Chat = z.object({
  id: z.string(),
  title: z.string(),
  kind: z.string(),
  model_id: z.string(),
  model_name: z.string(),
  assistant_id: z.string().nullable(),
  assistant_name: z.string().nullable(),
  project_id: z.string().nullable(),
  source_url: z.string().nullable(),
  last_message_preview: z.string(),
  updated_at: z.string(),
  is_saved: z.boolean(),
  message_count: z.number().int(),
  settings: ChatSettings.nullable(),
  share_url: z.string().nullable(),
});

const IdParams = z.object({ id: z.string().min(1).max(64) });

const ListChatsQuery = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(30),
});

// GET /chats — mock: assets/mock/chats.json
const ListChatsResponse = z.object({
  items: z.array(Chat),
  next_cursor: z.string().nullable(),
});

const CreateChatsBody = z
  .object({
    model_id: z.string().trim().min(1).max(64),
    assistant_id: z.string().max(36).optional(),
    project_id: z.string().uuid().optional(),
    kind: z.enum(['standard', 'assistant', 'voice']).optional(),
  })
  .strict();

const UpdateChatsBody = z
  .object({
    title: z.string().trim().min(1).max(120).optional(),
    model_id: z.string().trim().min(1).max(64).optional(),
  })
  .strict();

const UpdateChatsSettingsBody = ChatSettings.strict();

module.exports = {
  RESPONSE_LENGTHS, TONES, FONT_SIZES, Chat, IdParams, ListChatsQuery, ListChatsResponse, CreateChatsBody,
  UpdateChatsBody, UpdateChatsSettingsBody,
};
