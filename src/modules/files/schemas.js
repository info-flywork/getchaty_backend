'use strict';

const { z } = require('zod');

// POST /files — multipart (file, kind?): gövde şeması yok, alanlar service.upload'da doğrulanır.
// Yanıt: FileItem + MediaAsset uyumu (width / height 0, blurhash null) — Flutter ikisini de okur.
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

module.exports = { FileItem };
