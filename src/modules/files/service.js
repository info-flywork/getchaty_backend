'use strict';

const path = require('node:path');
const { randomUUID } = require('node:crypto');
const Busboy = require('busboy');
const JSZip = require('jszip');
const { AppError, notFound, unprocessable } = require('../../core/errors');
const { safeFetch } = require('../../core/safe_fetch');
const { createFilesRepository } = require('./repository');
const { extractText, canExtract, EXTRACT_BUDGET_MS } = require('./extract');

const MB = 1024 * 1024;
const FREE_MAX_BYTES = 10 * MB;
const PRO_MAX_BYTES = 25 * MB;
/** kind alanı = CDN klasörü (uygulamanın klasörünün içi) */
const FOLDERS = new Set(['files', 'chats', 'assistants']);

const OOXML = {
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['word', 'docx'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['excel', 'xlsx'],
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['powerpoint', 'pptx'],
};
/** Eski ikili Office (CFB): sihirli bayt hepsinde aynı → uzantıdan ayrılır */
const LEGACY = { doc: ['word', 'application/msword'], xls: ['excel', 'application/vnd.ms-excel'], ppt: ['powerpoint', 'application/vnd.ms-powerpoint'] };
const OOXML_PART = {
  docx: ['word', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'word/document.xml'],
  xlsx: ['excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'xl/workbook.xml'],
  pptx: ['powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'ppt/presentation.xml'],
};
const TEXT_MIME = { txt: 'text/plain', md: 'text/markdown', csv: 'text/csv' };
const AUDIO_MIME = { m4a: 'audio/mp4', mp3: 'audio/mpeg', wav: 'audio/wav' };
/** storeGenerated: mime → [tür, uzantı] */
const MIME_EXT = { 'application/pdf': ['pdf', 'pdf'], ...OOXML, ...Object.fromEntries(Object.entries(TEXT_MIME).map(([e, m]) => [m, ['text', e]])) };

const unsupported = (msg = 'Bu dosya türü desteklenmiyor') => new AppError(415, 'UNSUPPORTED_FILE', msg);

/** Özgün ad: yol ayıklanır, denetim karakterleri atılır, 200 karakter @param {string} raw */
function cleanName(raw) {
  const base = path.basename(String(raw).replace(/\\/g, '/')).replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return (base || 'dosya').slice(-200);
}

/** @type {Promise<any> | null} file-type yalnızca ESM: tip bildirimi yok */
let fileTypeMod = null;
/** İçerikten tür (uzantıya güvenilmez) — file-type ESM, dinamik yüklenir @param {Buffer} buf */
async function sniff(buf) {
  // @ts-ignore
  fileTypeMod ??= import('file-type');
  return (await fileTypeMod).fileTypeFromBuffer(buf);
}

/**
 * İçerikten tür tespiti → { kind, mime, ext } ya da 415.
 * @param {Buffer} buf @param {string} name
 */
async function detect(buf, name) {
  const nameExt = path.extname(name).slice(1).toLowerCase();
  const ft = await sniff(buf);
  if (ft) {
    if (ft.mime === 'application/pdf') return { kind: 'pdf', mime: ft.mime, ext: 'pdf' };
    if (OOXML[ft.mime]) return { kind: OOXML[ft.mime][0], mime: ft.mime, ext: OOXML[ft.mime][1] };
    // OOXML sihirli bayt çoğu zaman zip görünür (içerik türü bildirimi yoksa): uzantı + zip içindeki ana parça birlikte aranır
    if (ft.mime === 'application/zip' && OOXML_PART[nameExt]) {
      const zip = await JSZip.loadAsync(buf).catch(() => null);
      const [kind, mime, part] = OOXML_PART[nameExt];
      if (zip?.file(part)) return { kind, mime, ext: nameExt };
    }
    if (ft.mime === 'application/x-cfb' && LEGACY[nameExt]) return { kind: LEGACY[nameExt][0], mime: LEGACY[nameExt][1], ext: nameExt };
    if (AUDIO_MIME[ft.ext]) return { kind: 'audio', mime: AUDIO_MIME[ft.ext], ext: ft.ext };
    throw unsupported();
  }
  // sihirli baytı olmayan düz metin: uzantı izinli ve içerik geçerli UTF-8 (NUL yok)
  if (TEXT_MIME[nameExt] && !buf.includes(0)) {
    try {
      new TextDecoder('utf-8', { fatal: true }).decode(buf);
      return { kind: 'text', mime: TEXT_MIME[nameExt], ext: nameExt };
    } catch { /* geçersiz UTF-8 → aşağıda 415 */ }
  }
  throw unsupported();
}

/** @param {Buffer} buf ses süresi (ms); çözülemezse 415 @param {string} mime */
async function audioDuration(buf, mime) {
  try {
    const { parseBuffer } = await import('music-metadata');
    const meta = await parseBuffer(buf, { mimeType: mime });
    return Math.round((meta.format.duration ?? 0) * 1000);
  } catch {
    throw unsupported('Ses dosyası okunamadı');
  }
}

/** Metin çıkarımı en çok `ms` bekler; aşılırsa null (ilk kullanımda tamamlanır) @param {Promise<any>} p @param {number} ms */
function within(p, ms) {
  /** @type {NodeJS.Timeout} */
  let timer;
  const timeout = new Promise((ok) => { timer = setTimeout(() => ok('timeout'), ms); });
  p.catch(() => {}); // zaman aşımından sonra gelen hata yutulur
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Belge / ses dosyaları: yükleme (POST /files), içerikten tür tespiti, metin çıkarımı, CDN (deps.storage).
 * Diğer modüllerin kullandığı API: owned, text, storeGenerated, adoptImage, resolveAttachment.
 * register.js `deps.files` olarak kaydeder.
 * @param {import('../../container').Container} deps
 */
function createService(deps) {
  const { storage } = deps;
  const repo = createFilesRepository(deps.db);

  /** @param {any} row → FileItem (MediaAsset uyumlu) */
  const toItem = (row) => ({
    id: row.id,
    name: row.name,
    kind: row.kind,
    size_bytes: row.size_bytes,
    page_count: row.page_count ?? null,
    duration_ms: row.duration_ms ?? null,
    url: storage.url(row.path),
    thumb_url: row.path_thumb ? storage.url(row.path_thumb) : null,
    mime_type: row.mime_type,
    media_id: row.id,
    width: 0,
    height: 0,
    blurhash: null,
  });

  /** multipart: file (+ kind?) → bellek; sınırı aşarsa 413 @param {import('express').Request} req @param {number} maxBytes */
  function readUpload(req, maxBytes) {
    return new Promise((ok, bad) => {
      let bb;
      try {
        bb = Busboy({ headers: req.headers, defParamCharset: 'utf8', limits: { files: 1, fileSize: maxBytes, fields: 5 } });
      } catch {
        return bad(unsupported('multipart/form-data bekleniyor (alan: file)'));
      }
      let folder = 'files';
      let name = '';
      /** @type {Buffer[]} */
      const chunks = [];
      let tooBig = false;
      let gotFile = false;
      bb.on('field', (n, v) => { if (n === 'kind') folder = v; });
      bb.on('file', (n, stream, info) => {
        if (n !== 'file' || gotFile) return stream.resume();
        gotFile = true;
        name = info.filename;
        stream.on('data', (c) => chunks.push(c));
        stream.on('limit', () => { tooBig = true; });
      });
      bb.on('error', bad);
      bb.on('close', () => {
        if (tooBig) return bad(new AppError(413, 'FILE_TOO_LARGE', `Dosya en fazla ${Math.round(maxBytes / MB)} MB olabilir`));
        const file = Buffer.concat(chunks);
        if (!gotFile || !file.length) return bad(new AppError(422, 'FILE_REQUIRED', '"file" alanında dosya yok'));
        if (!FOLDERS.has(folder)) return bad(unprocessable('kind: files, chats ya da assistants olmalı'));
        ok({ file, name: cleanName(name), folder });
      });
      req.pipe(bb);
    });
  }

  /** CDN yolu: <klasör>/<yıl>/<ay>/<id>.<uzantı> (storage uygulamanın önekini ekler) */
  function pathFor(folder, id, ext) {
    const now = new Date();
    return `${folder}/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${id}.${ext}`;
  }

  /** Depolanan dosyanın baytları (metin çıkarımı yarım kaldıysa / ses eki) @param {string} p */
  async function readStored(p) {
    const mem = /** @type {any} */ (storage).files;
    if (mem) {
      const b = mem.get(`${storage.prefix}/${p}`);
      if (b) return b;
      throw notFound('Dosya bulunamadı', 'FILE_NOT_FOUND');
    }
    const url = storage.url(p);
    const res = await safeFetch(url, { allowHosts: [new URL(url).hostname], timeoutMs: 30_000, maxBytes: PRO_MAX_BYTES * 2 })
      .catch(() => null);
    if (!res || res.status >= 400) throw new AppError(502, 'STORAGE_ERROR', 'Dosya okunamadı');
    return res.body;
  }

  /** @param {string} p @param {Buffer} buf @param {string} mime */
  async function put(p, buf, mime) {
    try {
      await storage.put(p, buf, mime);
    } catch (err) {
      deps.logger.error('file_store_failed', { err: String(err) });
      throw new AppError(502, 'STORAGE_ERROR', 'Dosya kaydedilemedi, tekrar dene');
    }
  }

  const service = {
    /**
     * POST /files — sınır: ücretsiz 10 MB, Pro 25 MB. Metin çıkarımı en çok 8 sn; aşılırsa ilk kullanımda tamamlanır.
     * @param {any} user @param {import('express').Request} req
     */
    async upload(user, req) {
      const pro = await deps.entitlements.isActive(user.id);
      const { file, name, folder } = /** @type {{ file: Buffer, name: string, folder: string }} */ (
        await readUpload(req, pro ? PRO_MAX_BYTES : FREE_MAX_BYTES));
      const { kind, mime, ext } = await detect(file, name);
      const durationMs = kind === 'audio' ? await audioDuration(file, mime) : null;

      let text = null;
      let pages = null;
      let textDone = !canExtract(kind, ext);
      if (!textDone) {
        const r = await within(extractText(kind, ext, file), EXTRACT_BUDGET_MS).catch(() => null); // bozuk belge: metinsiz kabul
        if (r && r !== 'timeout') ({ text, pages } = r);
        textDone = r !== 'timeout';
      }

      const id = randomUUID();
      const p = pathFor(folder, id, ext);
      await put(p, file, mime);
      const row = await repo.create(user.id, { id, kind, name, mime, size: file.length, pages, durationMs, path: p, text, textDone, source: 'upload' });
      return toItem(row);
    },

    /** Sahiplik: kullanıcının kaydı (metin hariç) ya da null @param {any} user @param {string} id */
    async owned(user, id) {
      return repo.find(user.id, String(id));
    },

    /**
     * Çıkarılmış metin; yükleme sırasında yarım kaldıysa şimdi çıkarılır ve saklanır (analiz işi).
     * @param {any} user @param {string} id
     */
    async text(user, id) {
      const row = await repo.find(user.id, String(id));
      if (!row) throw notFound('Dosya bulunamadı', 'FILE_NOT_FOUND');
      if (!row.text_done) {
        const ext = path.extname(row.path).slice(1);
        const r = await extractText(row.kind, ext, await readStored(row.path)).catch(() => null);
        await repo.setText(user.id, row.id, r?.text ?? null, r?.pages ?? null);
      }
      return (await repo.textOf(user.id, row.id))?.extracted_text ?? '';
    },

    /**
     * Sunucunun ürettiği dosya (dışa aktarma / çeviri) → CDN + kayıt.
     * @param {any} user @param {{ name: string, mime: string, buffer: Buffer, source: 'export' | 'translation', projectId?: string | null }} o
     */
    async storeGenerated(user, { name, mime, buffer, source, projectId = null }) {
      const [kind, ext] = MIME_EXT[mime] ?? ['other', path.extname(name).slice(1).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin'];
      const id = randomUUID();
      const p = pathFor('files', id, ext);
      await put(p, buffer, mime);
      const row = await repo.create(user.id, {
        id, kind, name: cleanName(name), mime, size: buffer.length, pages: null, durationMs: null, path: p,
        text: kind === 'text' ? buffer.toString('utf8').slice(0, 200_000) : null, textDone: kind === 'text' || !canExtract(kind, ext),
        source, projectId,
      });
      return toItem(row);
    },

    /** Kullanıcının yüklediği görseli (media) dosya kaydına bağlar; tekrar çağrılırsa aynı kaydı döner
     * @param {any} user @param {string} mediaId */
    async adoptImage(user, mediaId) {
      const existing = await repo.findByMedia(user.id, String(mediaId));
      if (existing) return toItem(existing);
      const m = await repo.media(user.id, String(mediaId));
      if (!m) throw notFound('Görsel bulunamadı', 'FILE_NOT_FOUND');
      const row = await repo.create(user.id, {
        id: randomUUID(), kind: 'image', name: 'image.webp', mime: 'image/webp', size: m.bytes, pages: null, durationMs: null,
        path: m.path_full, thumbMediaId: m.id, text: null, textDone: true, source: 'upload',
      });
      return toItem(row);
    },

    /**
     * Sohbet / asistan eki: önce media (görsel), sonra user_files.
     * @param {any} user @param {string} id
     * @returns {Promise<{ type: 'image' | 'document' | 'audio', url: string, text?: string, buffer?: Buffer }>}
     */
    async resolveAttachment(user, id) {
      const media = await deps.media.owned(user, String(id));
      if (media) return { type: 'image', url: media.url };
      const row = await repo.find(user.id, String(id));
      if (!row) throw notFound('Ek bulunamadı', 'FILE_NOT_FOUND');
      const url = storage.url(row.path);
      if (row.kind === 'image') return { type: 'image', url };
      if (row.kind === 'audio') return { type: 'audio', url, buffer: await readStored(row.path) };
      return { type: 'document', url, text: await service.text(user, row.id) };
    },
  };
  return service;
}

module.exports = { createService, FREE_MAX_BYTES, PRO_MAX_BYTES };
