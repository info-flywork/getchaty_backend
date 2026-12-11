'use strict';

// POST /files sözleşme (FileItem + MediaAsset uyumu), tür tespiti, metin çıkarımı, sınırlar, sahiplik, hız sınırı.
const assert = require('node:assert/strict');
const { test, before, after } = require('node:test');
const JSZip = require('jszip');
const { setup } = require('./helpers');

/** @type {Awaited<ReturnType<typeof setup>>} */
let t;
before(async () => {
  t = await setup({ config: { MEDIA_DRIVER: 'memory' } });
});
after(() => t.close());

/** Mock'taki her alan yanıtta aynı tipte var mı (Flutter modeli bunu okur) */
function assertShape(actual, mock, where = 'data') {
  if (mock === null || mock === undefined) return;
  if (typeof mock === 'object') {
    for (const k of Object.keys(mock)) {
      assert.ok(actual && k in actual, `${where}.${k} yanıtta yok`);
      assertShape(actual[k], mock[k], `${where}.${k}`);
    }
    return;
  }
  if (actual !== null) assert.equal(typeof actual, typeof mock, `${where} tipi`);
}

/** Tek sayfalık, metinli en küçük PDF */
function makePdf(text) {
  const stream = `BT /F1 18 Tf 20 100 Td (${text}) Tj ET`;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offs = [];
  objs.forEach((o, n) => { offs.push(out.length); out += `${n + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}

const CT = '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>';
/** @param {Record<string, string>} files */
async function zipOf(files) {
  const z = new JSZip();
  z.file('[Content_Types].xml', files['[Content_Types].xml'] ?? CT);
  for (const [n, c] of Object.entries(files)) if (n !== '[Content_Types].xml') z.file(n, c);
  return z.generateAsync({ type: 'nodebuffer' });
}
const makeDocx = () => zipOf({ '[Content_Types].xml': '<Types><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>', 'word/document.xml': '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Merhaba belge</w:t></w:r></w:p></w:body></w:document>' });
const makeXlsx = () => zipOf({
  'xl/workbook.xml': '<workbook/>',
  'xl/sharedStrings.xml': '<sst><si><t>Ad</t></si><si><t>Ayşe &amp; Ali</t></si></sst>',
  'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1"><v>42</v></c></row><row r="2"><c r="A2" t="s"><v>1</v></c></row></sheetData></worksheet>',
});
const makePptx = () => zipOf({
  'ppt/presentation.xml': '<presentation/>',
  'ppt/slides/slide1.xml': '<p:sld><a:t>Birinci slayt</a:t></p:sld>',
  'ppt/slides/slide2.xml': '<p:sld><a:t>İkinci</a:t><a:t>slayt</a:t></p:sld>',
});
/** 1 sn, 8 kHz, 8 bit mono sessiz WAV */
function makeWav() {
  const data = Buffer.alloc(8000, 128);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(8000, 24); h.writeUInt32LE(8000, 28);
  h.writeUInt16LE(1, 32); h.writeUInt16LE(8, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

/** multipart yükleme (t.request yalnızca JSON) @param {string | null} token @param {Buffer | null} buf @param {string} name */
async function upload(token, buf, name, fields = {}) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  if (buf) fd.append('file', new Blob([new Uint8Array(buf)]), name);
  const res = await fetch(`${t.base}/files`, { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: fd });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}
const userOf = (uid) => t.deps.db.one('SELECT * FROM users WHERE firebase_uid = ?', [uid]);
/** kullanıcıyı oluşturur ve satırını döner */
async function mkUser(uid) {
  await t.request('GET', '/models', { token: `test:${uid}` });
  return userOf(uid);
}
/** @param {number} status */
const is = (status) => (/** @type {any} */ e) => e.status === status;
const UP = '.'.repeat(2);

test('POST /files kimlik ister', async () => {
  assert.equal((await t.request('POST', '/files')).status, 401);
  assert.equal((await upload(null, Buffer.from('x'), 'a.txt')).status, 401);
});

test('POST /files: PDF yüklenir, sözleşme alanları (FileItem + MediaAsset uyumu), CDN\'e yazılır, metin çıkarılır', async () => {
  const r = await upload('test:a', makePdf('Merhaba PDF'), 'rapor.pdf');
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const d = r.body.data;
  assertShape(d, { id: 'x', name: 'x', kind: 'x', size_bytes: 1, url: 'x', mime_type: 'x', media_id: 'x', width: 0, height: 0 });
  assert.equal(d.kind, 'pdf');
  assert.equal(d.name, 'rapor.pdf');
  assert.equal(d.mime_type, 'application/pdf');
  assert.equal(d.page_count, 1);
  assert.equal(d.duration_ms, null);
  assert.equal(d.thumb_url, null);
  assert.equal(d.blurhash, null);
  assert.equal(d.media_id, d.id);
  assert.match(d.url, /\/files\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.pdf$/);
  assert.ok([...t.deps.storage.files.keys()].some((k) => k.endsWith(`${d.id}.pdf`)));
  assert.match(await t.deps.files.text(await userOf('a'), d.id), /Merhaba PDF/);
});

test('belge türleri: docx / xlsx / pptx / md / csv metni çıkarılır, kind doğru', async () => {
  const me = await mkUser('docs');
  const cases = [
    [await makeDocx(), 'a.docx', 'word', /Merhaba belge/],
    [await makeXlsx(), 'b.xlsx', 'excel', /Ad\t42\nAyşe & Ali/],
    [await makePptx(), 'c.pptx', 'powerpoint', /Birinci slayt[\s\S]*İkinci slayt/],
    [Buffer.from('# Başlık\nmetin ✓'), 'd.md', 'text', /Başlık/],
    [Buffer.from('a,b\n1,2'), 'e.csv', 'text', /a,b/],
  ];
  for (const [buf, name, kind, re] of cases) {
    const r = await upload('test:docs', /** @type {Buffer} */ (buf), /** @type {string} */ (name));
    assert.equal(r.status, 201, `${name}: ${JSON.stringify(r.body)}`);
    assert.equal(r.body.data.kind, kind, String(name));
    assert.match(await t.deps.files.text(me, r.body.data.id), /** @type {RegExp} */ (re), String(name));
  }
  const p = await upload('test:docs', await makePptx(), 'f.pptx');
  assert.equal(p.body.data.page_count, 2);
});

test('eski Office (doc) uzantıyla kabul edilir, metin çıkarılmaz', async () => {
  const cfb = Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(600)]);
  const r = await upload('test:docs', cfb, 'eski.doc');
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.data.kind, 'word');
  assert.equal(r.body.data.mime_type, 'application/msword');
});

test('ses: WAV → kind audio + duration_ms', async () => {
  const r = await upload('test:a', makeWav(), 'kayit.wav');
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.data.kind, 'audio');
  assert.ok(Math.abs(r.body.data.duration_ms - 1000) <= 50, `süre ${r.body.data.duration_ms}`);
  assert.equal(r.body.data.page_count, null);
});

test('doğrulama: dosya yok 422 FILE_REQUIRED, içerik uzantıya uymuyorsa 415, kind geçersizse 422', async () => {
  const none = await upload('test:a', null, '', { kind: 'files' });
  assert.equal(none.status, 422);
  assert.equal(none.body.code, 'FILE_REQUIRED');
  // uzantı .pdf ama içerik düz metin → içerikten tespit: desteklenmez
  const fake = await upload('test:a', Buffer.from('sadece metin'), 'sahte.pdf');
  assert.equal(fake.status, 415);
  assert.equal(fake.body.code, 'UNSUPPORTED_FILE');
  // PNG bu uçta kabul edilmez (görsel için POST /media)
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  assert.equal((await upload('test:a', png, 'a.png')).status, 415);
  // ikili içerik .txt adıyla
  assert.equal((await upload('test:a', Buffer.from([0x4d, 0x5a, 0, 0, 1, 2]), 'x.txt')).status, 415);
  assert.equal((await upload('test:a', Buffer.from('x'), 'x.txt', { kind: `${UP}/etc` })).status, 422);
  assert.equal((await t.request('POST', '/files', { token: 'test:a', body: { file: 'x' } })).status, 415);
});

test('dosya adı: yol ayıklanır', async () => {
  const r = await upload('test:a', Buffer.from('merhaba'), `${UP}/${UP}/etc/passwd.txt`);
  assert.equal(r.status, 201);
  assert.equal(r.body.data.name, 'passwd.txt');
  assert.ok(!r.body.data.url.includes(UP));
});

test('boyut sınırı: ücretsiz 10 MB (413), Pro 25 MB', async () => {
  const big = (n) => Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(n)]);
  const over = await upload('test:size', big(10 * 1024 * 1024), 'b.pdf');
  assert.equal(over.status, 413);
  assert.equal(over.body.code, 'FILE_TOO_LARGE');
  const me = await userOf('size');
  await t.deps.db.run("INSERT INTO entitlements (user_id, entitlement) VALUES (?, 'premium')", [me.id]);
  const pro = await upload('test:size', Buffer.concat([Buffer.from('a'), Buffer.alloc(11 * 1024 * 1024, 97)]), 'p.txt');
  assert.equal(pro.status, 201, JSON.stringify(pro.body)); // 11 MB Pro'da sınır içinde
  assert.equal((await upload('test:size', big(25 * 1024 * 1024), 'b.pdf')).status, 413);
});

test('sahiplik: başkasının dosyası owned / text / resolveAttachment ile görünmez (404)', async () => {
  const mine = (await upload('test:owner', Buffer.from('gizli not'), 'g.txt')).body.data;
  const bad = await mkUser('intruder');
  const owner = await userOf('owner');
  assert.equal(await t.deps.files.owned(bad, mine.id), null);
  assert.ok(await t.deps.files.owned(owner, mine.id));
  await assert.rejects(() => t.deps.files.text(bad, mine.id), is(404));
  await assert.rejects(() => t.deps.files.resolveAttachment(bad, mine.id), is(404));
  await assert.rejects(() => t.deps.files.adoptImage(bad, mine.id), is(404));
});

test('metin çıkarımı yarım kaldıysa ilk kullanımda tamamlanır', async () => {
  const f = (await upload('test:lazy', Buffer.from('geç gelen metin'), 'l.txt')).body.data;
  const me = await userOf('lazy');
  await t.deps.db.run('UPDATE user_files SET extracted_text = NULL, text_done = 0 WHERE id = ?', [f.id]);
  assert.equal(await t.deps.files.text(me, f.id), 'geç gelen metin');
  const row = await t.deps.db.one('SELECT text_done FROM user_files WHERE id = ?', [f.id]);
  assert.equal(Boolean(row.text_done), true);
});

test('storeGenerated / adoptImage / resolveAttachment', async () => {
  const me = await mkUser('gen');
  const g = await t.deps.files.storeGenerated(me, { name: 'ceviri.txt', mime: 'text/plain', buffer: Buffer.from('çeviri'), source: 'translation' });
  assert.equal(g.kind, 'text');
  assert.equal((await t.deps.db.one('SELECT source FROM user_files WHERE id = ?', [g.id])).source, 'translation');
  assert.equal((await t.deps.files.resolveAttachment(me, g.id)).text, 'çeviri');

  const mid = '11111111-1111-4111-8111-111111111111';
  await t.deps.storage.put('images/2026/01/m-1080.webp', Buffer.from('img'), 'image/webp');
  await t.deps.storage.put('images/2026/01/m-320.webp', Buffer.from('th'), 'image/webp');
  await t.deps.db.run("INSERT INTO media (id, user_id, kind, path_full, path_thumb, width, height, bytes) VALUES (?, ?, 'images', 'images/2026/01/m-1080.webp', 'images/2026/01/m-320.webp', 10, 10, 3)", [mid, me.id]);
  const a = await t.deps.files.adoptImage(me, mid);
  assert.equal(a.kind, 'image');
  assert.match(a.thumb_url, /m-320\.webp$/);
  assert.equal((await t.deps.files.adoptImage(me, mid)).id, a.id); // tekrar: aynı kayıt
  assert.equal((await t.deps.files.resolveAttachment(me, mid)).type, 'image'); // media önce

  const w = (await upload('test:gen', makeWav(), 'k.wav')).body.data;
  const att = await t.deps.files.resolveAttachment(me, w.id);
  assert.equal(att.type, 'audio');
  assert.ok(Buffer.isBuffer(att.buffer) && att.buffer.length > 8000);
});

test('purge: hesap silinirken CDN dosyaları silinir', async () => {
  const f = (await upload('test:purge', Buffer.from('silinecek'), 's.txt')).body.data;
  const me = await userOf('purge');
  const key = [...t.deps.storage.files.keys()].find((k) => k.endsWith(`${f.id}.txt`));
  assert.ok(key);
  await require('../src/modules/files/purge').onPurge(me, t.deps);
  assert.ok(!t.deps.storage.files.has(key));
});

test('hız sınırı: dakikada en çok 20 yükleme', async () => {
  let last = 0;
  for (let i = 0; i < 22; i += 1) last = (await upload('test:rate', Buffer.from(`n${i}`), 'r.txt')).status;
  assert.equal(last, 429);
});
