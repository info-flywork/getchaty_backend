'use strict';

const { WebSocketServer } = require('ws');
const { extra } = require('../../config/env');
const { voiceIdOf } = require('../content/elevenlabs');
const { runCall } = require('./call');

const PATH = '/voice/live';

/**
 * Canlı sesli sohbet: HTTP sunucusuna WebSocket (`/voice/live`) ekler.
 * Adres: /voice/live?token=<Firebase ID token>&voice=<ses>&lang=<dil>
 * Pro ister; OPENAI_API_KEY ve ELEVENLABS_API_KEY gerekir.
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
      wss.handleUpgrade(req, socket, head, (ws) => {
        deps.logger.info('voice_live_start', { user_id: user.id, voice });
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
