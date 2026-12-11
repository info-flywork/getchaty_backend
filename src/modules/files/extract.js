'use strict';

const JSZip = require('jszip');

/** Çıkarılan metnin üst sınırı (user_files.extracted_text) */
const MAX_TEXT_CHARS = 200_000;
/** Yükleme isteğinde metin çıkarımına verilen süre; aşılırsa ilk kullanımda (analiz işi) tamamlanır */
const EXTRACT_BUDGET_MS = 8000;
/** Zip tabanlı belgelerde okunacak en çok sayfa / sayfa tablosu (zip bombası + süre sınırı) */
const MAX_PARTS = 500;

/** @param {string} s */
function decodeXml(s) {
  return s
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&');
}

/** @param {string} xml @param {string} tag örn. "a:t" → tüm <a:t>…</a:t> içerikleri */
function tagTexts(xml, tag) {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([^<]*)</${tag}>`, 'g');
  return [...xml.matchAll(re)].map((m) => decodeXml(m[1]));
}

/** @param {JSZip} zip @param {RegExp} re */
function partNames(zip, re) {
  return Object.keys(zip.files)
    .filter((n) => re.test(n))
    .sort((a, b) => Number(a.match(/(\d+)\.xml$/)?.[1]) - Number(b.match(/(\d+)\.xml$/)?.[1]))
    .slice(0, MAX_PARTS);
}

/** pptx: slayt başına <a:t> metinleri @param {Buffer} buf */
async function pptx(buf) {
  const zip = await JSZip.loadAsync(buf);
  const slides = partNames(zip, /^ppt\/slides\/slide\d+\.xml$/);
  const out = [];
  for (const name of slides) out.push(tagTexts(await /** @type {JSZip.JSZipObject} */ (zip.file(name)).async('string'), 'a:t').join(' '));
  return { text: out.join('\n\n'), pages: slides.length };
}

/** xlsx: paylaşılan metinler + hücre değerleri, satır satır (sekmeyle) @param {Buffer} buf */
async function xlsx(buf) {
  const zip = await JSZip.loadAsync(buf);
  const ssFile = zip.file('xl/sharedStrings.xml');
  const shared = ssFile
    ? [...(await ssFile.async('string')).matchAll(/<si>(.*?)<\/si>/gs)].map((m) => tagTexts(m[1], 't').join(''))
    : [];
  const out = [];
  for (const name of partNames(zip, /^xl\/worksheets\/sheet\d+\.xml$/)) {
    const xml = await /** @type {JSZip.JSZipObject} */ (zip.file(name)).async('string');
    for (const row of xml.matchAll(/<row\b[^>]*>(.*?)<\/row>/gs)) {
      const cells = [...row[1].matchAll(/<c\b([^>]*?)(?:\/>|>(.*?)<\/c>)/gs)].map((c) => {
        const inner = c[2] ?? '';
        if (/\bt="s"/.test(c[1])) return shared[Number(/<v>(\d+)<\/v>/.exec(inner)?.[1])] ?? '';
        if (/\bt="inlineStr"/.test(c[1])) return tagTexts(inner, 't').join('');
        return decodeXml(/<v>([^<]*)<\/v>/.exec(inner)?.[1] ?? '');
      });
      out.push(cells.join('\t'));
    }
  }
  return { text: out.join('\n'), pages: null };
}

/** @param {Buffer} buf */
async function docx(buf) {
  const mammoth = require('mammoth');
  return { text: (await mammoth.extractRawText({ buffer: buf })).value, pages: null };
}

/** @param {Buffer} buf */
async function pdf(buf) {
  const { PDFParse } = require('pdf-parse');
  const parser = new PDFParse({ data: new Uint8Array(buf) });
  try {
    const r = await parser.getText();
    return { text: r.text, pages: r.total ?? r.pages?.length ?? null };
  } finally {
    await parser.destroy().catch(() => {});
  }
}

/** @type {Record<string, (buf: Buffer) => Promise<{ text: string, pages: number | null }>>} */
const EXTRACTORS = {
  pdf,
  word: docx,
  excel: xlsx,
  powerpoint: pptx,
  text: async (buf) => ({ text: buf.toString('utf8'), pages: null }),
};

/**
 * Eski ikili biçimler (doc / xls / ppt) ve ses için metin çıkarımı yok (null döner).
 * @param {string} kind @param {string} ext @param {Buffer} buf
 * @returns {Promise<{ text: string, pages: number | null } | null>} çıkarım desteklenmiyorsa null; bozuk dosyada fırlatır
 */
async function extractText(kind, ext, buf) {
  const legacy = ['doc', 'xls', 'ppt'].includes(ext);
  const fn = legacy ? null : EXTRACTORS[kind];
  if (!fn) return null;
  const r = await fn(buf);
  return { text: r.text.replace(/\u0000/g, '').trim().slice(0, MAX_TEXT_CHARS), pages: r.pages };
}

/** Bu tür / uzantı için çıkarım yapılabilir mi (ilk kullanımda tamamlama kararı) @param {string} kind @param {string} ext */
const canExtract = (kind, ext) => !['doc', 'xls', 'ppt'].includes(ext) && kind in EXTRACTORS;

module.exports = { extractText, canExtract, MAX_TEXT_CHARS, EXTRACT_BUDGET_MS };
