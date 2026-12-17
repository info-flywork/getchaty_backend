'use strict';

const { defineModule } = require('../../core/route');
const { GetContentFaqResponse, ListContentAppsResponse, ListContentReleaseNotesResponse, ListVoicesResponse, CreateFeedbackBody, CreateSpeechBody, CreateSpeechResponse, TranscribeBody, TranscribeResponse } = require('./schemas');

// Yollar Flutter'ın çağırdığıyla BİREBİR (sözleşme). Handler yalnızca servisi çağırır.
module.exports = defineModule('content', '', [
  {
    method: 'get',
    path: '/content/faq',
    summary: 'SSS sort_order ASC, user.locale (yoksa en, tr). { items }. wrap(\'faq:<locale>\', 300).',
    auth: 'required',
    response: GetContentFaqResponse,
    handler: ({ user, params, query, body, deps }) => deps.content.getContentFaq(user, { ...params, ...query, ...body }),
  },
  {
    method: 'get',
    path: '/content/apps',
    summary: 'Diğer FlyWork uygulamaları { items: [{ id, name, tagline, icon_url, store_url }] } — store',
    auth: 'required',
    response: ListContentAppsResponse,
    handler: ({ user, req, deps }) => {
      // Platform: X-Platform başlığı, yoksa User-Agent'ta android
      const h = String(req.headers['x-platform'] ?? '').toLowerCase();
      const platform = h || (/android/i.test(String(req.headers['user-agent'] ?? '')) ? 'android' : 'ios');
      return deps.content.listContentApps(user, { platform });
    },
  },
  {
    method: 'get',
    path: '/content/release-notes',
    summary: 'Sürüm notları released_at DESC, en yeni is_current true; highlights user.locale. { items, ',
    auth: 'required',
    response: ListContentReleaseNotesResponse,
    handler: ({ user, params, query, body, deps }) => deps.content.listContentReleaseNotes(user, { ...params, ...query, ...body }),
  },
  {
    method: 'get',
    path: '/voices',
    summary: 'Sesli sohbet sesleri { items: [{ id, name, description, gender, preview_url }], next_curso',
    auth: 'required',
    response: ListVoicesResponse,
    handler: ({ user, params, query, body, deps }) => deps.content.listVoices(user, { ...params, ...query, ...body }),
  },
  {
    method: 'post',
    path: '/voices/speech',
    summary: 'Metni seçili sesle MP3 yapar (ElevenLabs) { url } — Pro; anahtar yoksa 503 TTS_UNAVAILABLE',
    auth: 'required',
    rateLimit: { windowMs: 60000, max: 30 },
    request: { body: CreateSpeechBody },
    response: CreateSpeechResponse,
    handler: ({ user, body, deps }) => deps.content.createSpeech(user, body),
  },
  {
    method: 'post',
    path: '/voices/transcribe',
    summary: 'Sesli sohbet kaydını yazıya çevirir (ElevenLabs Scribe) { text } — Pro; anahtar yoksa 503 STT_UNAVAILABLE',
    auth: 'required',
    rateLimit: { windowMs: 60000, max: 30 },
    request: { body: TranscribeBody },
    response: TranscribeResponse,
    handler: ({ user, body, deps }) => deps.content.transcribe(user, body),
  },
  {
    method: 'post',
    path: '/feedback',
    summary: 'kind ^[a-z_0-9]{2,24}$ (destek: bug / idea / other; değerlendirme: rating_1 … rating_5), t',
    auth: 'required',
    rateLimit: { windowMs: 3600000, max: 10 },
    request: { body: CreateFeedbackBody },
    response: null,
    handler: ({ user, params, query, body, deps }) => deps.content.createFeedback(user, { ...params, ...query, ...body }),
  },
]);
