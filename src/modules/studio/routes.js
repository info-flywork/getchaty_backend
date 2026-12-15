'use strict';

const { defineModule } = require('../../core/route');
const { CreateStudioImagesBody, CreateStudioImagesResponse, CreateStudioTransformsBody, CreateStudioTransformsResponse, CreateStudioVideosBody, CreateStudioVideosResponse, CreateStudioPromptsEnhanceBody, CreateStudioPromptsEnhanceResponse, GetMediaParams, GetMediaResponse, SaveMediaParams, SaveMediaBody, CancelJobsParams, CancelJobsBody, } = require('./schemas');

// Yollar Flutter'ın çağırdığıyla BİREBİR (sözleşme). Handler yalnızca servisi çağırır.
module.exports = defineModule('studio', '', [
  {
    method: 'post',
    path: '/studio/images',
    status: 202,
    summary: 'prompt 3–2000, aspect_ratio 1:1|9:16|16:9|4:5, reference_media_id ? (deps.media.owned → 40',
    auth: 'required',
    rateLimit: { windowMs: 60000, max: 6 },
    request: { body: CreateStudioImagesBody },
    response: CreateStudioImagesResponse,
    handler: ({ user, params, query, body, deps }) => deps.studio.createStudioImages(user, { ...params, ...query, ...body }),
  },
  {
    method: 'post',
    path: '/studio/transforms',
    status: 202,
    summary: 'media_id (kullanıcının görseli, deps.media.owned), style photoreal|anime|3d|cartoon|pixel|',
    auth: 'required',
    rateLimit: { windowMs: 60000, max: 6 },
    request: { body: CreateStudioTransformsBody },
    response: CreateStudioTransformsResponse,
    handler: ({ user, params, query, body, deps }) => deps.studio.createStudioTransforms(user, { ...params, ...query, ...body }),
  },
  {
    method: 'post',
    path: '/studio/videos',
    status: 202,
    premium: true, // video üretimi yalnız Pro
    summary: 'prompt 3–2000, duration_sec ∈ video_state.dart\'taki seçenekler (5 | 10 — sunucu sabit list',
    auth: 'required',
    rateLimit: { windowMs: 60000, max: 3 },
    request: { body: CreateStudioVideosBody },
    response: CreateStudioVideosResponse,
    handler: ({ user, params, query, body, deps }) => deps.studio.createStudioVideos(user, { ...params, ...query, ...body }),
  },
  {
    method: 'post',
    path: '/studio/prompts/enhance',
    summary: 'prompt 1–2000, tool image_generator|video_generator|image_transformer (StudioTool snake_ca',
    auth: 'required',
    rateLimit: { windowMs: 60000, max: 10 },
    request: { body: CreateStudioPromptsEnhanceBody },
    response: CreateStudioPromptsEnhanceResponse,
    handler: ({ user, params, query, body, deps }) => deps.studio.createStudioPromptsEnhance(user, { ...params, ...query, ...body }),
  },
  {
    method: 'get',
    path: '/media/:id',
    summary: 'Üretilen medya detayı (GeneratedMedia): sahiplik (user_id), silinmişse 404. url / thumb_ur',
    auth: 'required',
    request: { params: GetMediaParams },
    response: GetMediaResponse,
    handler: ({ user, params, query, body, deps }) => deps.studio.getMedia(user, { ...params, ...query, ...body }),
  },
  {
    method: 'post',
    path: '/media/:id/save',
    summary: 'Üretilen medyayı kütüphaneye kaydet: is_saved = 1 (idempotent). Cevap null.',
    auth: 'required',
    rateLimit: { windowMs: 60000, max: 60 },
    request: { params: SaveMediaParams, body: SaveMediaBody },
    response: null,
    handler: ({ user, params, query, body, deps }) => deps.studio.saveMedia(user, { ...params, ...query, ...body }),
  },
  {
    method: 'post',
    path: '/jobs/:id/cancel',
    summary: 'Kullanıcının kuyruktaki / çalışan stüdyo işini iptal: tasks satırı (user_id = ?, status IN',
    auth: 'required',
    rateLimit: { windowMs: 60000, max: 60 },
    request: { params: CancelJobsParams, body: CancelJobsBody },
    response: null,
    handler: ({ user, params, query, body, deps }) => deps.studio.cancelJobs(user, { ...params, ...query, ...body }),
  },
]);
