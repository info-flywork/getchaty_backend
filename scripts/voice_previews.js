'use strict';

/**
 * Ses seçimi ekranındaki örnek kayıtlar: her ses için kısa bir tanıtım cümlesini ElevenLabs ile okutur, depoya
 * yükler ve voices.preview_url alanını günceller. Tekrar çalıştırılabilir:  npm run seed:voices
 * (.env'de ELEVENLABS_API_KEY olmalı.)
 */
const { getConfig } = require('../src/config/env');
const { createDb } = require('../src/config/db');
const { createStorage } = require('../src/core/storage');
const { createSpeech } = require('../src/modules/content/elevenlabs');

/** Tanıtım cümlesi — her dilde ayrı kayıt (uygulama dili İngilizceyse örnek de İngilizce) */
const SAMPLES = {
  tr: (n) => `Merhaba, ben ${n}. Bugün sana nasıl yardımcı olabilirim?`,
  en: (n) => `Hi, I'm ${n}. How can I help you today?`,
  de: (n) => `Hallo, ich bin ${n}. Wie kann ich dir heute helfen?`,
  fr: (n) => `Bonjour, je suis ${n}. Comment puis-je t'aider aujourd'hui ?`,
  es: (n) => `Hola, soy ${n}. ¿Cómo puedo ayudarte hoy?`,
  it: (n) => `Ciao, sono ${n}. Come posso aiutarti oggi?`,
  pt: (n) => `Olá, eu sou ${n}. Como posso ajudar você hoje?`,
  ja: (n) => `こんにちは、${n}です。今日はどのようにお手伝いできますか？`,
  ko: (n) => `안녕하세요, 저는 ${n}입니다. 오늘 무엇을 도와드릴까요?`,
  zh: (n) => `你好，我是${n}。今天我能帮你什么？`,
  ru: (n) => `Привет, я ${n}. Чем я могу помочь тебе сегодня?`,
  hi: (n) => `नमस्ते, मैं ${n} हूँ। आज मैं आपकी क्या मदद कर सकता हूँ?`,
};

async function main() {
  const config = getConfig();
  const db = createDb(config);
  try {
    const speech = createSpeech({ storage: createStorage(config) });
    const voices = await db.query('SELECT id, name, i18n FROM voices ORDER BY sort_order');
    for (const v of voices) {
      const i18n = typeof v.i18n === 'string' ? JSON.parse(v.i18n) : v.i18n;
      for (const [lc, say] of Object.entries(SAMPLES)) {
        i18n[lc] = { ...i18n[lc], preview_url: await speech.synthesize(v.id, say(v.name)) };
      }
      // preview_url sütunu: dili olmayanlar için yedek (Türkçe)
      await db.run('UPDATE voices SET i18n = ?, preview_url = ? WHERE id = ?', [JSON.stringify(i18n), i18n.tr.preview_url, v.id]);
      console.log(`${v.name}: ${Object.keys(SAMPLES).length} dil`);
    }
    console.log(`Hazır (${voices.length})`);
  } finally {
    await db.close();
  }
}

if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });
