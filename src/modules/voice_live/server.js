'use strict';

const { WebSocketServer } = require('ws');
const { extra } = require('../../config/env');
const { voiceIdOf } = require('../content/elevenlabs');
const { runCall } = require('./call');

const PATH = '/voice/live';

/**
 * Canlı sesli sohbet: HTTP sunucusuna WebSocket (`/voice/live`) ekler.
 * Adres: /voice/live?token=<Firebase ID token>&voice=<ses>&lang=<dil>
 * Pro ister; OPENAI_API_KEY ve ELEVENLABS_API_KEY gerekir. Plan dakika kotası (haftalık 15 / aylık 45 dk)
 * dolunca { type: 'error', code: 'VOICE_LIMIT' } gönderilip 4002 ile kapanır.
 * @param {import('node:http').Server} server
 * @param {any} deps
 * @param {{ run?: typeof runCall }} [o]
 */
function attachVoiceLive(server, deps, o = {}) {
  const run = o.run ?? runCall;
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });

  server.on('upgrade', async (req, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://x');
    if (url.pathname !== PATH && url.pathname !== `/api${PATH}`) return;
    const reject = (code, msg) => {
      socket.write(`HTTP/1.1 ${code} ${msg}\r\nConnection: close\r\n\r\n`);
      socket.destroy();
    };
    try {
      const token = url.searchParams.get('token') ?? '';
      const decoded = token ? await deps.auth.decode({ headers: { authorization: `Bearer ${token}` } }) : null;
      if (!decoded) return reject(401, 'Unauthorized');
      const user = await deps.users.findByFirebaseUid(decoded.uid);
      if (!user || user.deleted_at) return reject(401, 'Unauthorized');
      if (!(await deps.entitlements.isActive(user.id))) return reject(403, 'Forbidden');
      if (!extra('OPENAI_API_KEY') || !extra('ELEVENLABS_API_KEY')) return reject(503, 'Service Unavailable');
      const voice = /^[a-z0-9_]{2,24}$/.test(url.searchParams.get('voice') ?? '') ? url.searchParams.get('voice') : 'nova';
      const lang = (url.searchParams.get('lang') ?? user.locale ?? 'en').slice(0, 2).toLowerCase();
      const left = await deps.wallet.voiceSecondsLeft(user);
      wss.handleUpgrade(req, socket, head, (ws) => {
        // Dakika kotası: hak yoksa hemen, varsa süre dolunca VOICE_LIMIT ile kapanır; süre bitişte yazılır
        if (!left || left <= 0) {
          ws.send(JSON.stringify({ type: 'error', code: 'VOICE_LIMIT' }));
          ws.close(4002, 'voice_limit');
          return;
        }
        const started = Date.now();
        const timer = setTimeout(() => {
          try {
            ws.send(JSON.stringify({ type: 'error', code: 'VOICE_LIMIT' }));
            ws.close(4002, 'voice_limit');
          } catch { /* yok say */ }
        }, left * 1000);
        ws.once('close', () => {
          clearTimeout(timer);
          const seconds = Math.min(left, (Date.now() - started) / 1000);
          deps.wallet.recordVoice(user, seconds).catch((err) => deps.logger.error('voice_usage_failed', { err }));
        });
        deps.logger.info('voice_live_start', { user_id: user.id, voice, seconds_left: left });
        run(ws, {
          voiceId: voiceIdOf(voice),
          voiceOf: (id) => voiceIdOf(/^[a-z0-9_]{2,24}$/.test(id) ? id : 'nova'),
          language: lang,
          logger: deps.logger,
        }).catch((err) => {
          deps.logger.error('voice_live_failed', { err });
          try { ws.close(1011); } catch { /* yok say */ }
        });
      });
    } catch (err) {
      deps.logger.warn('voice_live_auth_failed', { message: /** @type {Error} */ (err).message });
      reject(401, 'Unauthorized');
    }
  });
  return wss;
}

module.exports = { attachVoiceLive, PATH };
