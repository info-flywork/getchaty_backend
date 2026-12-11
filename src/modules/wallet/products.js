'use strict';

const { createWalletRepository } = require('./repository');

/** Token paketi: purchased_balance'a eklenir + defter satırı (şablon her mağaza işlemi için yalnızca bir kez çağırır). */
const pack = (tokens) => ({
  description: `${tokens} token`,
  /** @param {string} userId @param {import('mysql2/promise').PoolConnection} conn @param {import('../../container').Container} deps */
  async grant(userId, conn, deps) {
    await createWalletRepository(deps.db).addPurchased(userId, tokens, 'purchase', `getchaty_tokens_${tokens}`, conn);
    return { tokens };
  },
});

const entitlements = [];
const consumables = {
  getchaty_tokens_100: pack(100),
  getchaty_tokens_500: pack(500),
  getchaty_tokens_1500: pack(1500),
};

module.exports = { entitlements, consumables };
