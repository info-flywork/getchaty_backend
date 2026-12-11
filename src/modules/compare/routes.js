'use strict';

const { defineModule } = require('../../core/route');
const { ModelComparison, ComparisonAnswer, Chat, CreateCompareBody, IdParams, ModelBody, FeedbackParams, FeedbackBody } = require('./schemas');

// Yollar Flutter'ın çağırdığıyla BİREBİR (sözleşme). Handler yalnızca servisi çağırır.
module.exports = defineModule('compare', '/compare', [
  {
    method: 'post',
    path: '',
    summary: 'Aynı soruyu 2–4 modele paralel sor (ücret toplu, başarısız model iade)',
    auth: 'required',
    status: 201,
    rateLimit: { windowMs: 60_000, max: 6 },
    request: { body: CreateCompareBody },
    response: ModelComparison,
    handler: ({ user, body, deps }) => deps.compare.createCompare(user, body),
  },
  {
    method: 'post',
    path: '/:id/answers',
    summary: 'Karşılaştırmaya model ekle (en çok 4)',
    auth: 'required',
    status: 201,
    rateLimit: { windowMs: 60_000, max: 20 },
    request: { params: IdParams, body: ModelBody },
    response: ComparisonAnswer,
    handler: ({ user, params, body, deps }) => deps.compare.createCompareAnswers(user, { id: params.id, model_id: body.model_id }),
  },
  {
    method: 'post',
    path: '/:id/continue',
    summary: 'Seçilen modelle sohbete devam',
    auth: 'required',
    rateLimit: { windowMs: 60_000, max: 60 },
    request: { params: IdParams, body: ModelBody },
    response: Chat,
    handler: ({ user, params, body, deps }) => deps.compare.createCompareContinue(user, { id: params.id, model_id: body.model_id }),
  },
  {
    method: 'patch',
    path: '/:id/answers/:modelId/feedback',
    summary: 'Yanıta beğeni / beğenmeme',
    auth: 'required',
    rateLimit: { windowMs: 60_000, max: 60 },
    request: { params: FeedbackParams, body: FeedbackBody },
    response: null,
    handler: ({ user, params, body, deps }) =>
      deps.compare.updateCompareAnswersFeedback(user, { id: params.id, modelId: params.modelId, feedback: body.feedback }),
  },
]);
