'use strict';

const { z } = require('zod');

// Yanıt şemaları Flutter mock JSON'unun (mission_templates.json, mission_run.json) birebir karşılığı.

// GET /missions/templates — mock: assets/mock/mission_templates.json
const ListMissionsTemplatesResponse = z.object({
  items: z.array(z.object({
    id: z.string(),
    title: z.string(),
    description: z.string(),
    category: z.string(),
    estimated_minutes: z.number().int(),
    step_count: z.number().int(),
    icon_key: z.string(),
  })),
  next_cursor: z.null(),
});

const CreateMissionsBody = z
  .object({
    template_id: z.string().trim().min(1).max(32),
    goal: z.string().trim().min(3).max(2000),
    media_id: z.string().uuid().optional(),
  })
  .strict();

/** MissionRun — mock: assets/mock/mission_run.json (steps / report öğeleri sunucuda tanımlı) */
const MissionRun = z.object({
  id: z.string(),
  template_id: z.string(),
  title: z.string(),
  goal: z.string(),
  status: z.enum(['running', 'completed', 'failed', 'cancelled']),
  steps: z.array(z.object({
    id: z.string(),
    title: z.string(),
    detail: z.string(),
    status: z.enum(['pending', 'running', 'done']),
  })),
  completed_steps: z.number().int(),
  task_id: z.string().nullable(),
  report: z.array(z.object({ title: z.string(), body: z.string() })),
  is_saved: z.boolean(),
  created_at: z.string(),
});

// POST /missions — mock: assets/mock/mission_run.json
const CreateMissionsResponse = MissionRun;

const GetMissionsParams = z.object({ id: z.string().min(1).max(64) });

// GET /missions/:id — mock: assets/mock/mission_run.json
const GetMissionsResponse = MissionRun;

const CreateMissionsStopParams = z.object({ id: z.string().min(1).max(64) });

const CreateMissionsStopBody = z.object({}).strict();

const CreateMissionsRetryParams = z.object({ id: z.string().min(1).max(64) });

const CreateMissionsRetryBody = z.object({}).strict();

// POST /missions/:id/retry
const CreateMissionsRetryResponse = MissionRun;

const SaveMissionsParams = z.object({ id: z.string().min(1).max(64) });

const SaveMissionsBody = z.object({}).strict();

module.exports = { ListMissionsTemplatesResponse, CreateMissionsBody, CreateMissionsResponse, GetMissionsParams, GetMissionsResponse, CreateMissionsStopParams, CreateMissionsStopBody, CreateMissionsRetryParams, CreateMissionsRetryBody, CreateMissionsRetryResponse, SaveMissionsParams, SaveMissionsBody };
