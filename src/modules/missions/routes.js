'use strict';

const { defineModule } = require('../../core/route');
const { ListMissionsTemplatesResponse, CreateMissionsBody, CreateMissionsResponse, GetMissionsParams, GetMissionsResponse, CreateMissionsStopParams, CreateMissionsStopBody, CreateMissionsRetryParams, CreateMissionsRetryBody, CreateMissionsRetryResponse, SaveMissionsParams, SaveMissionsBody } = require('./schemas');

// Yollar Flutter'ın çağırdığıyla BİREBİR (sözleşme). Handler yalnızca servisi çağırır.
module.exports = defineModule('missions', '', [
  {
    method: 'get',
    path: '/missions/templates',
    summary: 'Etkin şablonlar sort_order ASC; title / description user.locale; step_count = steps uzunlu',
    auth: 'required',
    response: ListMissionsTemplatesResponse,
    handler: ({ user, params, query, body, deps }) => deps.missions.listMissionsTemplates(user, { ...params, ...query, ...body }),
  },
  {
    method: 'post',
    path: '/missions',
    summary: 'template_id (etkin; değilse 404), goal 3–2000, media_id ? (requires_file şablonda zorunlu ',
    auth: 'required',
    status: 201,
    rateLimit: { windowMs: 60000, max: 5 },
    request: { body: CreateMissionsBody },
    response: CreateMissionsResponse,
    handler: ({ user, params, query, body, deps }) => deps.missions.createMissions(user, { ...params, ...query, ...body }),
  },
  {
    method: 'get',
    path: '/missions/:id',
    summary: 'MissionRun (sahiplik; değilse 404). title şablondan (user.locale). İstemci tamamlanana kad',
    auth: 'required',
    request: { params: GetMissionsParams },
    response: GetMissionsResponse,
    handler: ({ user, params, query, body, deps }) => deps.missions.getMissions(user, { ...params, ...query, ...body }),
  },
  {
    method: 'post',
    path: '/missions/:id/stop',
    summary: 'Çalışan görevi durdur: status cancelled, tasks satırı failed/CANCELLED (studio\'daki ile ay',
    auth: 'required',
    rateLimit: { windowMs: 60000, max: 60 },
    request: { params: CreateMissionsStopParams, body: CreateMissionsStopBody },
    response: null,
    handler: ({ user, params, query, body, deps }) => deps.missions.createMissionsStop(user, { ...params, ...query, ...body }),
  },
  {
    method: 'post',
    path: '/missions/:id/retry',
    summary: 'Başarısız / durdurulmuş görevi aynı hedefle yeniden başlatır: yeni MissionRun (değilse 409 NOT_RETRYABLE)',
    auth: 'required',
    status: 201,
    rateLimit: { windowMs: 60000, max: 5 },
    request: { params: CreateMissionsRetryParams, body: CreateMissionsRetryBody },
    response: CreateMissionsRetryResponse,
    handler: ({ user, params, query, body, deps }) => deps.missions.createMissionsRetry(user, { ...params, ...query, ...body }),
  },
  {
    method: 'post',
    path: '/missions/:id/save',
    summary: 'Raporu kaydet: is_saved = 1 (yalnızca completed → değilse 409 NOT_COMPLETED). Cevap null.',
    auth: 'required',
    rateLimit: { windowMs: 60000, max: 60 },
    request: { params: SaveMissionsParams, body: SaveMissionsBody },
    response: null,
    handler: ({ user, params, query, body, deps }) => deps.missions.saveMissions(user, { ...params, ...query, ...body }),
  },
]);
