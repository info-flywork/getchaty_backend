'use strict';

const { randomUUID } = require('node:crypto');
const { z } = require('zod');
const { AppError, notFound, conflict } = require('../../core/errors');
const { defineTask } = require('../tasks/service');
const { createMissionsRepository } = require('./repository');

/** Aynı anda çalışabilecek görev sayısı */
const MAX_RUNNING = 2;
/** Pro'da görev bedeli (Sonnet ile çok adımlı rapor ≈ 0,2 $) */
const MISSION_COST = 50;
/** Görevlerde kullanılan model (ücretsiz kullanıcıya açık, hızlı) */
const MISSION_MODEL = 'claude-sonnet-5-5';
const MAX_SECTIONS = 8;
const FILE_CHARS = 20_000;
/** Önceki adımın rapora aktarılan bölümü: STEP_WORDS'lük not kesilmeden sığar */
const CONTEXT_CHARS = 12_000;
/** Ara adım notu: hedef uzunluk (istemde) ve onu yarıda kesmeyecek token payı */
const STEP_WORDS = 500;
const STEP_MAX_TOKENS = 4000;
/** Rapor adımı: Türkçe 8 bölüm 3000 token'ı aşıp JSON'u yarıda kesiyordu */
const REPORT_MAX_TOKENS = 8000;
/** Görev arka planda çalışır: uzun rapor sohbetin 55 sn sınırına takılmasın */
const STEP_TIMEOUT_MS = 150_000;

/** Kullanıcının dili → i18n JSON (user.locale → en → tr) */
const pickI18n = (i18n, locale) => i18n?.[locale] ?? i18n?.en ?? i18n?.tr ?? { title: '', description: '' };
const pickTitle = (i18n, locale) => i18n?.[locale] ?? i18n?.en ?? i18n?.tr ?? '';
const lang = (locale) => String(locale || 'en').slice(0, 2).toLowerCase();

/** Rapor cevabı (API10: dış cevap doğrulanır) */
const ReportReply = z.object({
  sections: z.array(z.object({ title: z.string().trim().min(1).max(200), body: z.string().trim().min(1).max(8000) })).min(1).max(MAX_SECTIONS),
});

/** Model cevabından JSON'u ayıklar (kod çiti / önsöz olabilir) @param {string} text */
function parseReport(text) {
  const a = text.indexOf('{');
  const b = text.lastIndexOf('}');
  let raw = null;
  try {
    raw = a >= 0 && b > a ? JSON.parse(text.slice(a, b + 1)) : null;
  } catch { /* geçersiz JSON */ }
  const p = ReportReply.safeParse(raw);
  if (p.success) return p.data.sections;
  const saved = salvageSections(text);
  if (!saved.length) throw new AppError(502, 'AI_UPSTREAM_ERROR', 'Yapay zekâ cevabı anlaşılamadı');
  return saved;
}

/** Yarıda kesilmiş ya da bozuk JSON'dan tamamlanmış bölümleri kurtarır; yarım kalan son bölüm atılır
 * @param {string} text @returns {{ title: string, body: string }[]} */
function salvageSections(text) {
  const str = '"((?:[^"\\\\]|\\\\[\\s\\S])*)"';
  const re = new RegExp(`"title"\\s*:\\s*${str}\\s*,\\s*"body"\\s*:\\s*${str}`, 'g');
  const out = [];
  for (const m of text.matchAll(re)) {
    try {
      // modelin metin içine kaçışsız koyduğu satır sonları JSON'da geçersizdir
      const [title, body] = [m[1], m[2]].map((s) =>
        JSON.parse(`"${s.replace(/\r?\n/g, '\\n').replace(/\t/g, '\\t')}"`).trim());
      if (title && body) out.push({ title: title.slice(0, 200), body: body.slice(0, 8000) });
    } catch { /* bu bölüm okunamadı */ }
    if (out.length === MAX_SECTIONS) break;
  }
  return out;
}

const oneLine = (s, n) => s.replace(/\s+/g, ' ').trim().slice(0, n);

/**
 * Görev işi: her adımda yapay zekâ çağrısı; adım çıktıları sonraki adıma bağlam, son adım rapor bölümlerini üretir.
 * Her adım başında iptal kontrolü; hata → failed + iade.
 * @param {import('../tasks/service').TaskCtx} ctx
 */
async function runMission({ input, user, stage, deps }) {
  const repo = createMissionsRepository(deps.db);
  const run = await repo.findForTask(user.id, input.runId);
  if (!run) throw new AppError(404, 'NOT_FOUND', 'Görev bulunamadı');
  const tpl = await repo.template(input.templateId);
  const plan = tpl?.steps ?? [];
  const locale = lang(await repo.localeOf(user.id));
  const cancelled = () => new AppError(409, 'CANCELLED', 'Görev durduruldu');

  try {
    const model = await deps.models.resolve(MISSION_MODEL);
    let fileText = '';
    if (run.file_id) fileText = String(await deps.files.text({ id: user.id }, run.file_id)).slice(0, FILE_CHARS);
    const outputs = [];
    let report = [];

    for (let i = 0; i < plan.length; i += 1) {
      if (!(await repo.isRunning(run.id))) throw cancelled();
      const last = i === plan.length - 1;
      await stage(plan[i].key, Math.round((i / plan.length) * 100));
      await repo.markStep(run.id, i, 'running');

      const ctxText = outputs.map((o, k) => `## ${k + 1}\n${o.slice(0, CONTEXT_CHARS)}`).join('\n\n');
      const prompt = [
        `Goal: ${run.goal}`,
        fileText ? `Attached document:\n${fileText}` : '',
        ctxText ? `Previous steps output:\n${ctxText}` : '',
        `Current step (${i + 1}/${plan.length}): ${plan[i].instruction}`,
        last
          ? `Reply ONLY with JSON: {"sections":[{"title":"...","body":"..."}]} — at most ${MAX_SECTIONS} sections, body in plain text, at most 150 words per section. The reader sees only this report: never mention steps, notes or missing/truncated input.`
          : `Reply with concise notes for this step only, at most ${STEP_WORDS} words. Finish every point.`,
      ].filter(Boolean).join('\n\n');
      const ask = () => deps.models.chat({
        model,
        system: `You are an expert assistant carrying out a multi-step task for the user. Write in the user's language (locale: ${locale}).`,
        messages: [{ role: 'user', content: prompt }],
        maxTokens: last ? REPORT_MAX_TOKENS : STEP_MAX_TOKENS,
        timeoutMs: STEP_TIMEOUT_MS,
      });
      const r = await ask();

      if (last) {
        try {
          report = parseReport(r.content);
        } catch {
          // okunamayan rapor: önceki adımlar boşa gitmesin, yalnızca bu adım bir kez daha
          deps.logger.warn('mission_report_unreadable', { runId: run.id, chars: r.content.length });
          report = parseReport((await ask()).content);
        }
        if (!(await repo.isRunning(run.id))) throw cancelled();
        await repo.markStep(run.id, i, 'done', oneLine(report[0].title, 160));
      } else {
        outputs.push(r.content);
        await repo.markStep(run.id, i, 'done', oneLine(r.content, 160));
      }
    }
    if (!(await repo.complete(run.id, report))) throw cancelled();
    return { run_id: run.id };
  } catch (err) {
    // Çalışırken hata → failed + tam iade (token ya da ücretsiz deneme hakkı); iptal edilmişse (stop) iade orada yapıldı
    if (/** @type {any} */ (err)?.code !== 'CANCELLED' && (await repo.fail(run.id))) {
      await deps.wallet.refund(user, run.token_cost, { reason: 'mission_failed', refId: run.id });
    }
    throw err;
  }
}

defineTask('mission.run', runMission);

/**
 * AI Görevler: şablonlar (tohum), görevi başlat (kuyrukta), ilerleme, durdur, raporu kaydet.
 * register.js `deps.missions` olarak kaydeder.
 * @param {import('../../container').Container} deps
 */
function createService(deps) {
  const repo = createMissionsRepository(deps.db);

  /** @param {any} row @param {string} locale */
  const toRun = (row, locale) => ({
    id: row.id,
    template_id: row.template_id,
    title: pickI18n(row.i18n, locale).title,
    goal: row.goal,
    status: row.status,
    steps: row.steps ?? [],
    completed_steps: row.completed_steps,
    task_id: row.task_id ?? null,
    report: row.report ?? [],
    is_saved: Boolean(row.is_saved),
    created_at: new Date(row.created_at).toISOString(),
  });

  return {
    /** GET /missions/templates — etkin şablonlar, kullanıcının dilinde; liste herkese aynı → dil başına önbellek
     * @param {any} user @param {any} _input */
    async listMissionsTemplates(user, _input) {
      const locale = lang(user.locale);
      return deps.cache.wrap(`missions:templates:${locale}`, 300, async () => ({
        items: (await repo.listTemplates()).map((r) => {
          const t = pickI18n(r.i18n, locale);
          return {
            id: r.id, title: t.title, description: t.description, category: r.category,
            estimated_minutes: r.estimated_minutes, step_count: Number(r.step_count), icon_key: r.icon_key,
          };
        }),
        next_cursor: null,
      }), ['missions']);
    },

    /** POST /missions — görevi başlatır (201 + MissionRun; iş kuyrukta)
     * @param {any} user @param {{ template_id: string, goal: string, media_id?: string }} input */
    async createMissions(user, input) {
      const tpl = await repo.template(input.template_id);
      if (!tpl) throw notFound('Görev şablonu bulunamadı');
      let fileId = null;
      if (input.media_id) {
        const file = await deps.files.owned(user, input.media_id);
        if (!file) throw notFound('Dosya bulunamadı', 'FILE_NOT_FOUND');
        fileId = file.id;
      } else if (tpl.requires_file) {
        throw new AppError(422, 'FILE_REQUIRED', 'Bu görev için bir dosya yüklemelisin');
      }
      if ((await repo.countRunning(user.id)) >= MAX_RUNNING) {
        throw conflict(`Aynı anda en fazla ${MAX_RUNNING} görev çalışabilir`, 'LIMIT_REACHED');
      }

      // Ücret: Pro → MISSION_COST token; ücretsiz → token yok, tek görev denemesi (sonra 403 PREMIUM_REQUIRED)
      const newId = randomUUID(); // hak kaydı görev kimliğiyle: başarısız / erken durdurulan görevde geri verilir
      const free = await deps.wallet.useFree(user, 'mission', { refId: newId });
      const cost = free ? 0 : MISSION_COST;
      if (cost > 0) await deps.wallet.spend(user, cost, { reason: 'mission', refId: newId });

      const locale = lang(user.locale);
      const steps = tpl.steps.map((s) => ({ id: s.key, title: pickTitle(s.title_i18n, locale), detail: '', status: 'pending' }));
      let runId;
      try {
        runId = await repo.create(user.id, { id: newId, templateId: tpl.id, goal: input.goal, fileId, steps, tokenCost: cost });
      } catch (err) {
        await deps.wallet.refund(user, cost, { reason: 'mission_failed', refId: newId });
        throw err;
      }
      const task = await deps.tasks.enqueue(user, 'mission.run', { runId, templateId: tpl.id }, { etaS: tpl.estimated_minutes * 60 });
      await repo.setTask(runId, task.task_id);
      return toRun(await repo.find(user.id, runId), locale);
    },

    /** GET /missions/:id — sahiplik sorguda (başkasınınki 404)
     * @param {any} user @param {{ id: string }} input */
    async getMissions(user, input) {
      const row = await repo.find(user.id, input.id);
      if (!row) throw notFound('Görev bulunamadı');
      return toRun(row, lang(user.locale));
    },

    /** POST /missions/:id/retry — başarısız / durdurulmuş görevi aynı hedef ve dosyayla yeniden başlatır (yeni görev; 201)
     * @param {any} user @param {{ id: string }} input */
    async createMissionsRetry(user, input) {
      const row = await repo.findForTask(user.id, input.id);
      if (!row) throw notFound('Görev bulunamadı');
      if (row.status !== 'failed' && row.status !== 'cancelled') {
        throw conflict('Yalnızca başarısız ya da durdurulmuş görev yeniden denenebilir', 'NOT_RETRYABLE');
      }
      return this.createMissions(user, { template_id: row.template_id, goal: row.goal, media_id: row.file_id ?? undefined });
    },

    /** POST /missions/:id/stop — çalışanı durdurur; hiçbir adım bitmediyse iade. Bitmiş görevde idempotent
     * @param {any} user @param {{ id: string }} input */
    async createMissionsStop(user, input) {
      const row = await repo.find(user.id, input.id);
      if (!row) throw notFound('Görev bulunamadı');
      if (row.status === 'running' && (await repo.cancel(user.id, row.id))) {
        if (row.task_id) await repo.cancelTask(user.id, row.task_id);
        const fresh = await repo.find(user.id, row.id);
        if (fresh.completed_steps === 0) { // token ya da ücretsiz deneme hakkı geri verilir
          await deps.wallet.refund(user, row.token_cost, { reason: 'mission_cancelled', refId: row.id });
        }
      }
      return null;
    },

    /** POST /missions/:id/save — yalnızca tamamlanmış rapor
     * @param {any} user @param {{ id: string }} input */
    async saveMissions(user, input) {
      const row = await repo.find(user.id, input.id);
      if (!row) throw notFound('Görev bulunamadı');
      if (row.status !== 'completed') throw conflict('Görev henüz tamamlanmadı', 'NOT_COMPLETED');
      await repo.save(user.id, row.id);
      return null;
    },
  };
}

module.exports = { createService, parseReport };
