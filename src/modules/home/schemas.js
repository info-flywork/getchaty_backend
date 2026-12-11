'use strict';

const { z } = require('zod');
const { Chat } = require('../chats/schemas');
const { ModelItem } = require('../models/schemas');
const { ListAssistantsResponse } = require('../assistants/schemas');
const { ListMissionsTemplatesResponse } = require('../missions/schemas');
const { GetMeResponse } = require('../profile/schemas');

// Bu uçların Flutter mock'u yok (ekran uçları, E1): şekil tasarımdan; iç parçalar kendi modüllerinin şemalarıyla aynı.

// GET /me/bootstrap
const GetMeBootstrapResponse = z.object({
  me: GetMeResponse,
  billing: z.object({
    plan: z.string(),
    token_balance: z.number().int(),
    renews_at: z.string().nullable(),
  }),
  entitlements: z.array(z.string()),
  config: z.object({
    free_daily_tokens: z.number().int(),
    costs: z.object({
      image: z.number().int(),
      transform: z.number().int(),
      video_per_5s: z.number().int(),
      youtube: z.number().int(),
      file_analysis: z.number().int(),
      file_translation: z.number().int(),
      cover: z.number().int(),
    }),
    max_upload_mb: z.number(),
    min_supported_build: z.number().int(),
  }),
  models_etag: z.string(),
});

// GET /home
const GetHomeResponse = z.object({
  me: z.object({
    token_balance: z.number().int(),
    plan: z.string(),
    name: z.string(),
    avatar_thumb_url: z.string().nullable(),
  }),
  featured_models: z.array(ModelItem),
  assistants: ListAssistantsResponse.shape.items,
  recent_chats: z.array(Chat),
  mission_templates: ListMissionsTemplatesResponse.shape.items,
});

module.exports = { GetMeBootstrapResponse, GetHomeResponse };
