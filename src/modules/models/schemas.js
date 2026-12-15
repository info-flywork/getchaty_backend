'use strict';

const { z } = require('zod');

// GET /models — mock: assets/mock/models.json (upstream_model / is_active iç alan, cevapta yok)
const ModelItem = z.object({
  id: z.string(),
  name: z.string(),
  provider: z.string(),
  tagline: z.string(),
  tier: z.string(),
  capabilities: z.array(z.string()),
  token_cost: z.number().int(),
  is_featured: z.boolean(),
  featured_order: z.number().int(),
  is_quick_pick: z.boolean(),
  requires_premium: z.boolean(),
  icon_url: z.string().nullable(),
});

const ListModelsResponse = z.object({
  items: z.array(ModelItem),
  next_cursor: z.string().nullable(),
});

module.exports = { ModelItem, ListModelsResponse };
