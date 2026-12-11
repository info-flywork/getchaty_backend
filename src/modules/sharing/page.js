'use strict';

/** HTML metni için kaçış (kullanıcı içeriği asla ham basılmaz) @param {unknown} v */
const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

/** @type {Record<string, Record<string, string>>} */
const TEXT = {
  tr: { you: 'Kullanıcı', ai: 'Yapay zekâ', chats: 'Sohbetler', media: 'Görseller', empty: 'Bu içerik artık yok', emptyHint: 'Bağlantı geçersiz ya da paylaşım kaldırılmış.', cta: 'Getchaty uygulamasını indir' },
  en: { you: 'User', ai: 'AI', chats: 'Chats', media: 'Images', empty: 'This content is no longer available', emptyHint: 'The link is invalid or sharing was removed.', cta: 'Get the Getchaty app' },
};

/** Accept-Language → desteklenen dil @param {string} header */
const langOf = (header) => (/^\s*tr/i.test(header) ? 'tr' : 'en');

const CSS = `body{margin:0;background:#f6f7f9;color:#1b1d21;font:16px/1.5 -apple-system,Segoe UI,Roboto,sans-serif}
main{max-width:720px;margin:0 auto;padding:20px 16px 48px}h1{font-size:22px;margin:8px 0 16px}h2{font-size:16px;margin:24px 0 8px;color:#555}
.msg{padding:10px 14px;border-radius:14px;margin:8px 0;white-space:pre-wrap;word-wrap:break-word;background:#fff}
.msg.user{background:#e4ecff}.who{font-size:12px;color:#667;margin-bottom:2px}ul{padding-left:18px}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.grid img{width:100%;aspect-ratio:1;object-fit:cover;border-radius:10px}
.cta{margin-top:32px;padding:16px;border-radius:14px;background:#fff;text-align:center}.cta a{margin:0 8px;color:#2757d6}`;

const STORES = [
  ['App Store', 'https://apps.apple.com/search?term=Getchaty'],
  ['Google Play', 'https://play.google.com/store/apps/details?id=com.example.getchaty'],
];

/** @param {string} title @param {string} body @param {string} lang */
function layout(title, body, lang) {
  const t = TEXT[lang];
  const links = STORES.map(([n, u]) => `<a href="${esc(u)}" rel="noopener nofollow">${esc(n)}</a>`).join('');
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>${esc(title)}</title><style>${CSS}</style></head>
<body><main>${body}<div class="cta"><p>${esc(t.cta)}</p>${links}</div></main></body></html>`;
}

/** @param {string} lang → 404 sayfası */
const notFoundPage = (lang) => layout(TEXT[lang].empty, `<h1>${esc(TEXT[lang].empty)}</h1><p>${esc(TEXT[lang].emptyHint)}</p>`, lang);

/** @param {{ title: string }} chat @param {{ role: string, content: string }[]} messages @param {string} lang */
function chatPage(chat, messages, lang) {
  const t = TEXT[lang];
  const items = messages.map((m) =>
    `<div class="msg ${m.role === 'user' ? 'user' : 'ai'}"><div class="who">${esc(m.role === 'user' ? t.you : t.ai)}</div>${esc(m.content)}</div>`).join('');
  return layout(chat.title, `<h1>${esc(chat.title)}</h1>${items}`, lang);
}

/** @param {{ name: string }} project @param {{ title: string }[]} chats @param {string[]} thumbUrls @param {string} lang */
function projectPage(project, chats, thumbUrls, lang) {
  const t = TEXT[lang];
  const list = chats.length ? `<h2>${esc(t.chats)}</h2><ul>${chats.map((c) => `<li>${esc(c.title)}</li>`).join('')}</ul>` : '';
  const grid = thumbUrls.length
    ? `<h2>${esc(t.media)}</h2><div class="grid">${thumbUrls.map((u) => `<img src="${esc(u)}" alt="" loading="lazy">`).join('')}</div>` : '';
  return layout(project.name, `<h1>${esc(project.name)}</h1>${list}${grid}`, lang);
}

module.exports = { esc, langOf, notFoundPage, chatPage, projectPage };
