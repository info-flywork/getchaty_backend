'use strict';

const { z } = require('zod');

/** Sunucu sabit listeleri (Flutter seçenekleriyle aynı) */
const STYLES = ['photoreal', 'anime', '3d', 'cartoon', 'pixel', 'sketch'];
const SIMILARITIES = ['low', 'medium', 'high'];
const IMAGE_RATIOS = ['1:1', '9:16', '16:9', '4:5'];
const VIDEO_RATIOS = ['9:16', '16:9', '1:1'];
const VIDEO_DURATIONS = [5, 10];
const MOTIONS = ['calm', 'balanced', 'dynamic'];
const TOOLS = ['image_generator', 'video_generator', 'image_transformer'];

const CreateStudioImagesBody = z
  .object({
    prompt: z.string().trim().min(3).max(2000),
    aspect_ratio: z.enum(/** @type {[string, ...string[]]} */ (IMAGE_RATIOS)),
    reference_media_id: z.string().uuid().nullish(),
  })
  .strict();

// POST /studio/images — mock: assets/mock/studio_job_image.json
const StudioJob = z.object({
  task_id: z.string(),
  status: z.string(),
  eta_s: z.number().int().nullable(),
  tool: z.string(),
  token_cost: z.number().int(),
  prompt: z.string(),
  style_label: z.string().nullable(),
  aspect_ratio: z.string(),
});
const CreateStudioImagesResponse = StudioJob;

const CreateStudioTransformsBody = z
  .object({
    media_id: z.string().uuid(),
    style: z.enum(/** @type {[string, ...string[]]} */ (STYLES)),
    similarity: z.enum(/** @type {[string, ...string[]]} */ (SIMILARITIES)),
  })
  .strict();

// POST /studio/transforms — mock: assets/mock/studio_job_image.json
const CreateStudioTransformsResponse = StudioJob;

const CreateStudioVideosBody = z
  .object({
    prompt: z.string().trim().min(3).max(2000),
    duration_sec: z.number().int().refine((n) => VIDEO_DURATIONS.includes(n), 'Süre 5 ya da 10 sn olmalı'),
    aspect_ratio: z.enum(/** @type {[string, ...string[]]} */ (VIDEO_RATIOS)),
    motion: z.enum(/** @type {[string, ...string[]]} */ (MOTIONS)),
    start_media_id: z.string().uuid().nullish(),
  })
  .strict();

// POST /studio/videos — mock: assets/mock/studio_job_video.json
const CreateStudioVideosResponse = StudioJob;

const CreateStudioPromptsEnhanceBody = z
  .object({
    prompt: z.string().trim().min(1).max(2000),
    tool: z.enum(/** @type {[string, ...string[]]} */ (TOOLS)),
  })
  .strict();

// POST /studio/prompts/enhance — mock: assets/mock/studio_prompt_enhance.json
const CreateStudioPromptsEnhanceResponse = z.object({
  prompt: z.string(),
});

const GetMediaParams = z.object({ id: z.string().min(1).max(64) });

// GET /media/:id — mock: assets/mock/generated_media.json
const GetMediaResponse = z.object({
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

const SaveMediaParams = z.object({ id: z.string().min(1).max(64) });

const SaveMediaBody = z.object({}).strict();

const CancelJobsParams = z.object({ id: z.string().min(1).max(64) });

const CancelJobsBody = z.object({}).strict();

module.exports = {
  STYLES, SIMILARITIES, IMAGE_RATIOS, VIDEO_RATIOS, VIDEO_DURATIONS, MOTIONS, TOOLS,
  CreateStudioImagesBody, CreateStudioImagesResponse, CreateStudioTransformsBody, CreateStudioTransformsResponse,
  CreateStudioVideosBody, CreateStudioVideosResponse, CreateStudioPromptsEnhanceBody, CreateStudioPromptsEnhanceResponse,
  GetMediaParams, GetMediaResponse, SaveMediaParams, SaveMediaBody, CancelJobsParams, CancelJobsBody,
};
