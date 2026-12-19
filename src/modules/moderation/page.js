'use strict';

const { esc } = require('../sharing/page');

const T = {
  tr: {
    title: 'İçeriği rapor et', ask: 'Bu sayfayı neden rapor ediyorsun?', done: 'Teşekkürler, raporun alındı.',
    doneHint: 'Paylaşım bağlantısı incelenene kadar kapatıldı. Ekibimiz raporu 24 saat içinde inceler.',
    invalid: 'Bağlantı geçersiz.',
    reasons: { sexual: 'Cinsel / müstehcen içerik', violence: 'Şiddet', hate: 'Nefret söylemi', harassment: 'Taciz / zorbalık',
      self_harm: 'Kendine zarar', minors: 'Çocuk güvenliği', ip: 'Telif / marka ihlali', spam: 'Spam', other: 'Diğer' },
  },
  en: {
    title: 'Report content', ask: 'Why are you reporting this page?', done: 'Thanks, your report was received.',
    doneHint: 'The shared link has been disabled pending review. Our team reviews reports within 24 hours.',
    invalid: 'This link is invalid.',
    reasons: { sexual: 'Sexual / explicit content', violence: 'Violence', hate: 'Hate speech', harassment: 'Harassment / bullying',
      self_harm: 'Self-harm', minors: 'Child safety', ip: 'Copyright / trademark', spam: 'Spam', other: 'Other' },
  },
};

const CSS = `body{margin:0;background:#f6f7f9;color:#1b1d21;font:16px/1.5 -apple-system,Segoe UI,Roboto,sans-serif}
main{max-width:560px;margin:0 auto;padding:24px 16px}h1{font-size:22px}a.r{display:block;padding:12px 14px;margin:8px 0;
background:#fff;border-radius:12px;color:#1b1d21;text-decoration:none}`;

/** @param {string} token @param {'choose' | 'done' | 'invalid'} state @param {'tr' | 'en'} lang */
function reportPage(token, state, lang) {
  const t = T[lang];
  let body;
  if (state === 'invalid') body = `<h1>${esc(t.invalid)}</h1>`;
  else if (state === 'done') body = `<h1>${esc(t.done)}</h1><p>${esc(t.doneHint)}</p>`;
  else {
    body = `<h1>${esc(t.title)}</h1><p>${esc(t.ask)}</p>${Object.entries(t.reasons)
      .map(([k, v]) => `<a class="r" rel="nofollow" href="/s/${esc(token)}/report?reason=${esc(k)}">${esc(v)}</a>`).join('')}`;
  }
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>${esc(t.title)}</title><style>${CSS}</style></head><body><main>${body}</main></body></html>`;
}

module.exports = { reportPage };
