'use strict';

// ÜRETİLDİ: scripts/register.js (npm run register) — elle düzenleme; modül klasörüne dosya ekle.

/** @type {import('../core/route').Module[]} */
const modules = [
  require('./assistants/routes'),
  require('./chats/routes'),
  require('./compare/routes'),
  require('./content/routes'),
  require('./files/routes'),
  require('./home/routes'),
  require('./inbox/routes'),
  require('./library/routes'),
  require('./messages/routes'),
  require('./missions/routes'),
  require('./models/routes'),
  require('./moderation/routes'),
  require('./profile/routes'),
  require('./projects/routes'),
  require('./session/routes'),
  require('./sharing/routes'),
  require('./studio/routes'),
  require('./studio_docs/routes'),
  require('./wallet/routes'),
];

/** @param {import('../container').Container} c */
function registerServices(c) {
  c.assistants = require('./assistants/service').createService(c);
  c.chats = require('./chats/service').createService(c);
  c.compare = require('./compare/service').createService(c);
  c.content = require('./content/service').createService(c);
  c.files = require('./files/service').createService(c);
  c.home = require('./home/service').createService(c);
  c.inbox = require('./inbox/service').createService(c);
  c.library = require('./library/service').createService(c);
  c.messages = require('./messages/service').createService(c);
  c.missions = require('./missions/service').createService(c);
  c.models = require('./models/service').createService(c);
  c.moderation = require('./moderation/service').createService(c);
  c.profile = require('./profile/service').createService(c);
  c.projects = require('./projects/service').createService(c);
  c.session = require('./session/service').createService(c);
  c.sharing = require('./sharing/service').createService(c);
  c.studio = require('./studio/service').createService(c);
  c.studioDocs = require('./studio_docs/service').createService(c);
  c.wallet = require('./wallet/service').createService(c);
}

/** @type {import('../jobs').Job[]} */
const jobs = [
  ...require('./studio/jobs').jobs,
];

/** @type {Record<string, Record<string, { title: string, body: string }>>} */
const templates = Object.assign({}, {});

const products = {
  entitlements: [...(require('./wallet/products').entitlements || [])],
  consumables: Object.assign({}, require('./wallet/products').consumables || {}),
};

/** @type {((user: any, deps: any) => Promise<void>)[]} */
const purgeHooks = [require('./files/purge').onPurge, require('./studio/purge').onPurge];

module.exports = { modules, registerServices, jobs, templates, products, purgeHooks };
