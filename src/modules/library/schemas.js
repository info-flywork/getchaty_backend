'use strict';

const { z } = require('zod');

// Yanıt şemaları Flutter mock JSON'unun (library.json, library_search.json, project_detail.json) birebir karşılığı.

const Project = z.object({
  id: z.string(),
  name: z.string(),
  item_count: z.number().int(),
  updated_at: z.string(),
  chats: z.array(z.never()),
  media: z.array(z.never()),
  files: z.array(z.never()),
  share_url: z.string().nullable(),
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
  last_message_preview: z.string().nullable(),
  updated_at: z.string(),
  is_saved: z.boolean(),
  message_count: z.number().int(),
  settings: z.record(z.string(), z.unknown()).nullable(),
  share_url: z.string().nullable(),
});

const Media = z.object({
  id: z.string(),
  kind: z.string(),
  prompt: z.string(),
  style_label: z.string().nullable(),
  aspect_ratio: z.string(),
  token_cost: z.number().int(),
  url: z.string(),
  thumb_url: z.string(),
  variation_urls: z.array(z.string()),
  is_saved: z.boolean(),
  project_id: z.string().nullable(),
  duration_sec: z.number().int().nullable(),
  tool: z.string(),
  created_at: z.string(),
});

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
});

// GET /library
const GetLibraryResponse = z.object({
  projects: z.array(Project),
  recent_media: z.array(Media),
  history: z.array(z.object({
    id: z.string(),
    kind: z.enum(['chat', 'image', 'video']),
    ref_id: z.string(),
    title: z.string(),
    updated_at: z.string(),
    thumb_url: z.string().nullable(),
  })),
});

// GET /library/search
const GetLibrarySearchQuery = z.object({
  q: z.string().trim().min(2).max(100),
  type: z.enum(['all', 'projects', 'chats', 'media']).optional(),
}).strict();

const GetLibrarySearchResponse = z.object({
  query: z.string(),
  total: z.number().int(),
  projects: z.array(Project),
  chats: z.array(Chat),
  media: z.array(Media),
});

// GET /projects/:id
const GetProjectsParams = z.object({ id: z.string().min(1).max(64) });

const GetProjectsResponse = z.object({
  id: z.string(),
  name: z.string(),
  item_count: z.number().int(),
  updated_at: z.string(),
  chats: z.array(Chat),
  media: z.array(Media),
  files: z.array(FileItem),
  share_url: z.string().nullable(),
});

module.exports = { GetLibraryResponse, GetLibrarySearchQuery, GetLibrarySearchResponse, GetProjectsParams, GetProjectsResponse };
