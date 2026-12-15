'use strict';

const { randomUUID } = require('node:crypto');
const { AppError, notFound, conflict, unprocessable } = require('../../core/errors');
const { createCompareRepository } = require('./repository');

/** Bir karşılaştırmadaki en çok model */
const MAX_MODELS = 4;
/** Tek modelin yanıt bekleme sınırı */
const MODEL_TIMEOUT_MS = 45_000;

/** Sohbet başlığı: sorunun ilk 60 karakteri (tek satır) @param {string} text */
const titleOf = (text) => Array.from(String(text).replace(/\s+/g, ' ').trim()).slice(0, 60).join('') || 'Chat';

/** @param {any} row → ComparisonAnswer */
const toAnswer = (row) => ({
  model_id: row.model_id,
  model_name: row.model_name,
  content: row.content,
  latency_ms: row.latency_ms,
  is_selected: Boolean(row.is_selected),
  feedback: row.feedback,
});

/**
 * Model karşılaştırma: aynı soruyu 2–4 modele paralel sor, model ekle, beğeni, seçilen modelle sohbete devam.
 * register.js `deps.compare` olarak kaydeder.
 * @param {import('../../container').Container} deps
 */
function createService(deps) {
  const repo = createCompareRepository(deps.db);

  /** Sahip olunan karşılaştırma yoksa 404 @param {any} user @param {string} id @param {any} [conn] @param {boolean} [lock] */
  async function mustFind(user, id, conn, lock) {
    const row = await repo.find(user.id, id, conn, lock);
    if (!row) throw notFound('Karşılaştırma bulunamadı');
    return row;
  }

  /** Model etkin + kullanılabilir @param {any} user @param {string} modelId */
  async function usableModel(user, modelId) {
    const model = await deps.models.resolve(modelId);
    await deps.models.assertUsable(user, model);
    return model;
  }

  /** Tek model yanıtı (45 sn sınır) — hata fırlatmaz: { content, latencyMs, error }
   * @param {any} model @param {string} question */
  async function ask(model, question) {
    const started = Date.now();
    /** @type {NodeJS.Timeout | undefined} */
    let timer;
    try {
      const limit = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new AppError(502, 'AI_UPSTREAM_ERROR', 'Model zamanında yanıt vermedi')), MODEL_TIMEOUT_MS);
      });
      const reply = await Promise.race([deps.models.chat({ model, messages: [{ role: 'user', content: question }] }), limit]);
      return { content: String(reply.content ?? ''), latencyMs: Math.max(1, Date.now() - started), error: null };
    } catch (error) {
      return { content: '', latencyMs: 0, error };
    } finally {
      clearTimeout(timer);
    }
  }

  /** İade (hata asıl akışı bozmaz) @param {any} user @param {number} cost @param {string} refId @param {string | null} [quotaRef] ücretsiz hak (null → geri verilmez) */
  async function refundQuietly(user, cost, refId, quotaRef = refId) {
    await deps.wallet.refund(user, cost, { reason: 'compare_failed', refId, quotaRef }).catch((/** @type {any} */ e) =>
      deps.logger.warn('compare_refund_failed', { err: String(e) }));
  }

  return {
    /** POST /compare — modeller doğrulanır, ücret tek transaction'da toplu, yanıtlar paralel; başarısız model iade
     * @param {any} user @param {{ question: string, model_ids: string[], chat_id?: string }} input */
    async createCompare(user, input) {
      if (input.chat_id && !(await deps.chats.owned(user, input.chat_id))) throw notFound('Sohbet bulunamadı');
      const models = [];
      for (const id of input.model_ids) models.push(await usableModel(user, id));

      // hiçbiri çalışmadan hepsi ödenir (yetmezse 402 ve hiçbir ücret düşmez)
      const refId = `cmp:${Date.now()}`;
      const costs = await deps.db.tx(async (conn) => {
        // ücretsiz kullanıcı: tek karşılaştırma denemesi (token yok); Pro: model başına chargeText
        if (await deps.wallet.useFree(user, 'compare', { refId }, conn)) return models.map(() => 0);
        const list = [];
        for (const m of models) list.push(await deps.wallet.chargeText(user, m, { reason: 'compare', refId }, conn));
        return list;
      });

      const results = await Promise.all(models.map((m) => ask(m, input.question)));
      let failed = 0;
      const allFailed = results.every((r) => r.error);
      for (const [i, r] of results.entries()) {
        if (r.error) {
          failed += 1;
          deps.logger.warn('compare_model_failed', { model: models[i].id, err: String(r.error) });
          // ücretsiz deneme hakkı yalnızca hiçbir model yanıt veremediyse geri verilir
          await refundQuietly(user, costs[i], refId, allFailed ? refId : null);
        }
      }
      if (failed === models.length) {
        const first = /** @type {any} */ (results[0].error);
        throw first instanceof AppError && first.status === 503 ? first : new AppError(502, 'AI_UPSTREAM_ERROR', 'Modeller yanıt veremedi');
      }

      const firstOk = results.findIndex((r) => !r.error);
      const answers = models.map((m, i) => ({
        modelId: m.id, modelName: m.name, content: results[i].content, latencyMs: results[i].latencyMs, selected: i === firstOk,
      }));
      const id = await deps.db.tx((conn) => repo.insert({ userId: user.id, chatId: input.chat_id ?? null, question: input.question, answers }, conn));
      const row = await mustFind(user, id);
      return {
        id,
        question: row.question,
        created_at: new Date(row.created_at).toISOString(),
        answers: (await repo.answers(id)).map(toAnswer),
      };
    },

    /** POST /compare/:id/answers — modeli ekle (en çok 4); aynı model varsa mevcut yanıt, ücret yok
     * @param {any} user @param {{ id: string, model_id: string }} input */
    async createCompareAnswers(user, input) {
      const cmp = await mustFind(user, input.id);
      const existing = await repo.answer(cmp.id, input.model_id);
      if (existing) return toAnswer(existing);
      if ((await repo.answers(cmp.id)).length >= MAX_MODELS) throw conflict('En fazla 4 model karşılaştırılabilir', 'LIMIT_REACHED');
      const model = await usableModel(user, input.model_id);

      const quotaRef = randomUUID(); // aynı karşılaştırmaya birden çok ekleme: hak kaydı her eklemede ayrı
      const cost = await deps.wallet.chargeText(user, model, { reason: 'compare_add', refId: cmp.id, quotaRef });
      const r = await ask(model, cmp.question);
      if (r.error) {
        await refundQuietly(user, cost, cmp.id, quotaRef);
        const e = /** @type {any} */ (r.error);
        throw e instanceof AppError && e.status === 503 ? e : new AppError(502, 'AI_UPSTREAM_ERROR', 'Model yanıt veremedi');
      }

      // yarış: üretim sürerken başka istek modeli eklemiş / sınır dolmuş olabilir → kilitli yeniden denetim
      const saved = await deps.db.tx(async (conn) => {
        await repo.find(user.id, cmp.id, conn, true);
        const dup = await repo.answer(cmp.id, model.id, conn);
        if (dup) return { row: dup, added: false };
        const list = await repo.answers(cmp.id, conn);
        if (list.length >= MAX_MODELS) return { row: null, added: false };
        await repo.insertAnswer(cmp.id, { modelId: model.id, modelName: model.name, content: r.content, latencyMs: r.latencyMs, position: list.length }, conn);
        return { row: await repo.answer(cmp.id, model.id, conn), added: true };
      });
      if (!saved.added) await refundQuietly(user, cost, cmp.id);
      if (!saved.row) throw conflict('En fazla 4 model karşılaştırılabilir', 'LIMIT_REACHED');
      return toAnswer(saved.row);
    },

    /** POST /compare/:id/continue — seçilen yanıtla sohbet (var olanın modeli değişir ya da yeni sohbet); tek transaction
     * @param {any} user @param {{ id: string, model_id: string }} input */
    async createCompareContinue(user, input) {
      const cmp = await mustFind(user, input.id);
      const answer = await repo.answer(cmp.id, input.model_id);
      if (!answer) throw notFound('Bu karşılaştırmada böyle bir model yok');
      if (!answer.content) throw unprocessable('Bu modelin yanıtı yok');
      const model = await usableModel(user, answer.model_id);

      const chatId = await deps.db.tx(async (conn) => {
        const existing = cmp.chat_id ? await deps.chats.owned(user, cmp.chat_id, conn) : null;
        let id;
        if (existing) {
          id = existing.id;
          await repo.setChatModel(user.id, id, model.id, conn);
        } else {
          id = (await deps.chats.createForTool(user, { kind: 'standard', title: titleOf(cmp.question), modelId: model.id }, conn)).id;
          await repo.setChat(cmp.id, id, conn);
        }
        await deps.messages.appendExchange(user, { id }, {
          userContent: cmp.question,
          reply: { content: answer.content, modelId: model.id, modelName: model.name },
        }, conn);
        await repo.select(cmp.id, model.id, conn);
        return id;
      });
      return deps.chats.getChats(user, chatId);
    },

    /** PATCH /compare/:id/answers/:modelId/feedback — cevap null
     * @param {any} user @param {{ id: string, modelId: string, feedback: string }} input */
    async updateCompareAnswersFeedback(user, input) {
      const cmp = await mustFind(user, input.id);
      if (!(await repo.answer(cmp.id, input.modelId))) throw notFound('Yanıt bulunamadı');
      await repo.setFeedback(cmp.id, input.modelId, input.feedback);
      return null;
    },
  };
}

module.exports = { createService, MAX_MODELS };
