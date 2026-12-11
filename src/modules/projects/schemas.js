'use strict';

const { z } = require('zod');

// Yanıt şemaları Flutter mock JSON'unun (project_detail.json / project_file.json) karşılığı.

const Name = z.string().trim().min(1).max(80);
const IdParams = z.object({ id: z.string().min(1).max(64) });

const CreateProjectsBody = z.object({ name: Name }).strict();

// Project: sohbet / medya / dosya listeleri bu uçlarda boş döner (detay ucu doldurur)
const Project = z.object({
  id: z.string(),
  name: z.string(),
  item_count: z.number().int(),
  updated_at: z.string(),
  chats: z.array(z.any()),
  media: z.array(z.any()),
  files: z.array(z.any()),
  share_url: z.string().nullable(),
});

const CreateProjectsResponse = Project;

const UpdateProjectsParams = IdParams;

const UpdateProjectsBody = z.object({ name: Name }).strict();

const UpdateProjectsResponse = Project;

const RemoveProjectsParams = IdParams;

const RemoveProjectsResponse = z.object({ id: z.string(), deleted: z.boolean() });

const CreateProjectsFilesParams = IdParams;

const CreateProjectsFilesBody = z.object({ media_id: z.string().min(1).max(64) }).strict();

// POST /projects/:id/files — mock: assets/mock/project_file.json (files modülünün FileItem'ı)
const CreateProjectsFilesResponse = z.object({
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

module.exports = { CreateProjectsBody, CreateProjectsResponse, UpdateProjectsParams, UpdateProjectsBody, UpdateProjectsResponse, RemoveProjectsParams, RemoveProjectsResponse, CreateProjectsFilesParams, CreateProjectsFilesBody, CreateProjectsFilesResponse };
