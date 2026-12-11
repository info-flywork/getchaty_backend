'use strict';

const { z } = require('zod');

// Yanıt şemaları Flutter mock JSON'unun (comparison.json / comparison_answer.json / chat.json) birebir karşılığı.

const ComparisonAnswer = z.object({
  model_id: z.string(),
  model_name: z.string(),
  content: z.string(),
  latency_ms: z.number().int(),
  is_selected: z.boolean(),
  feedback: z.enum(['none', 'liked', 'disliked']),
});

const ModelComparison = z.object({
  id: z.string(),
  question: z.string(),
  created_at: z.string(),
  answers: z.array(ComparisonAnswer),
});

const ChatSettings = z.object({
  response_length: z.string(),
  tone: z.string(),
  font_size: z.string(),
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

const ModelId = z.string().trim().min(1).max(64);

// POST /compare
const CreateCompareBody = z
  .object({
    question: z.string().trim().min(1).max(4000),
    model_ids: z.array(ModelId).min(2).max(4).refine((a) => new Set(a).size === a.length, 'Modeller benzersiz olmalı'),
    chat_id: z.string().uuid().optional(),
  })
  .strict();

const IdParams = z.object({ id: z.string().uuid() });

// POST /compare/:id/answers, POST /compare/:id/continue
const ModelBody = z.object({ model_id: ModelId }).strict();

// PATCH /compare/:id/answers/:modelId/feedback
const FeedbackParams = z.object({ id: z.string().uuid(), modelId: ModelId });
const FeedbackBody = z.object({ feedback: z.enum(['none', 'liked', 'disliked']) }).strict();

module.exports = {
  ComparisonAnswer, ModelComparison, Chat, CreateCompareBody, IdParams, ModelBody, FeedbackParams, FeedbackBody,
};
