'use strict';

const { z } = require('zod');

// Yanıt şemaları Flutter mock JSON'unun birebir karşılığı; istek gövdeleri boş ve katı (izinsiz alan 422).

const ShareChatsParams = z.object({ id: z.string().min(1).max(64) });

const ShareChatsBody = z.object({}).strict();

// POST /chats/:id/share — mock: assets/mock/chat_share.json
const ShareChatsResponse = z.object({
  share_url: z.string(),
});

const ShareProjectsParams = z.object({ id: z.string().min(1).max(64) });

const ShareProjectsBody = z.object({}).strict();

// POST /projects/:id/share — mock: assets/mock/project_share.json
const ShareProjectsResponse = z.object({
  share_url: z.string(),
});

// GET /s/:token — sunucu HTML (raw); biçimsiz belirteç de 404 sayfası verir
const GetSParams = z.object({ token: z.string().min(1).max(64) });

module.exports = { ShareChatsParams, ShareChatsBody, ShareChatsResponse, ShareProjectsParams, ShareProjectsBody, ShareProjectsResponse, GetSParams };
