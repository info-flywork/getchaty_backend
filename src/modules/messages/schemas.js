'use strict';

const { z } = require('zod');
const { Chat } = require('../chats/schemas');

// Yanıt şemaları Flutter mock JSON'unun (chat_messages.json / chat_reply.json / chats_export.json) karşılığı.

const SMART_ACTIONS = /** @type {const} */ (['improve', 'shorten', 'expand', 'translate', 'change_tone', 'bulletize']);
const TONES = /** @type {const} */ (['standard', 'friendly', 'professional', 'creative']);

/** FileItem (files modülündeki şekille aynı) */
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

const ChatMessage = z.object({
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

const ListChatsMessagesParams = z.object({ id: z.string().min(1).max(64) });

const ListChatsMessagesQuery = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

// GET /chats/:id/messages — mock: assets/mock/chat_messages.json (+ chat: ekran tek istekle açılır)
const ListChatsMessagesResponse = z.object({
  items: z.array(ChatMessage),
  next_cursor: z.string().nullable(),
  chat: Chat,
});

const CreateChatsMessagesParams = z.object({ id: z.string().min(1).max(64) });

const CreateChatsMessagesBody = z
  .object({
    // Sesli mesaj / yalnız ek: metin boş olabilir (aşağıda en az biri şart)
    content: z.string().trim().max(8000).default(''),
    // Flutter FileItem gönderir; yalnızca media_id okunur (kalanı sunucudan çözülür)
    attachments: z.array(z.object({ media_id: z.string().min(1).max(64) })).max(5).default([]),
    web_search: z.boolean().default(false),
    tools: z.record(z.string().max(40), z.union([z.boolean(), z.string().max(200), z.number()]))
      .refine((o) => Object.keys(o).length <= 10, 'En fazla 10 anahtar').default({}),
  })
  .strict()
  .refine((b) => b.content.length > 0 || b.attachments.length > 0, { message: 'Mesaj boş olamaz', path: ['content'] });

// POST /chats/:id/messages — mock: assets/mock/chat_reply.json
const CreateChatsMessagesResponse = ChatMessage;

const CreateChatsMessagesRegenerateParams = z.object({ id: z.string().min(1).max(64), messageId: z.string().min(1).max(64) });

const CreateChatsMessagesRegenerateBody = z.object({}).strict();

// POST /chats/:id/messages/:messageId/regenerate — mock: assets/mock/chat_reply.json
const CreateChatsMessagesRegenerateResponse = ChatMessage;

const CreateChatsMessagesTransformParams = z.object({ id: z.string().min(1).max(64), messageId: z.string().min(1).max(64) });

const CreateChatsMessagesTransformBody = z
  .object({
    // istemci camelCase (changeTone) gönderebilir
    action: z.enum([...SMART_ACTIONS, 'changeTone']),
    language: z.string().regex(/^[A-Za-z]{2,3}([-_][A-Za-z0-9]{2,8})*$/).min(2).max(10).optional(),
    tone: z.enum(TONES).optional(),
  })
  .strict();

// POST /chats/:id/messages/:messageId/transform — mock: assets/mock/chat_reply.json
const CreateChatsMessagesTransformResponse = ChatMessage;

const UpdateChatsMessagesFeedbackParams = z.object({ id: z.string().min(1).max(64), messageId: z.string().min(1).max(64) });

const UpdateChatsMessagesFeedbackBody = z
  .object({
    feedback: z.enum(['none', 'liked', 'disliked']),
  })
  .strict();

const CreateChatsExportBody = z.object({}).strict();

// POST /chats/export — mock: assets/mock/chats_export.json
const CreateChatsExportResponse = FileItem;

module.exports = { SMART_ACTIONS, TONES, FileItem, ChatMessage, ListChatsMessagesParams, ListChatsMessagesQuery, ListChatsMessagesResponse, CreateChatsMessagesParams, CreateChatsMessagesBody, CreateChatsMessagesResponse, CreateChatsMessagesRegenerateParams, CreateChatsMessagesRegenerateBody, CreateChatsMessagesRegenerateResponse, CreateChatsMessagesTransformParams, CreateChatsMessagesTransformBody, CreateChatsMessagesTransformResponse, UpdateChatsMessagesFeedbackParams, UpdateChatsMessagesFeedbackBody, CreateChatsExportBody, CreateChatsExportResponse };
