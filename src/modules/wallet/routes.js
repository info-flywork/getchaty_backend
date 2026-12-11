'use strict';

const { defineModule } = require('../../core/route');
const { GetMeBillingResponse, ListBillingProductsResponse, CreateBillingPurchasesBody, CreateBillingPurchasesResponse, RestoreBillingBody, RestoreBillingResponse } = require('./schemas');

// Yollar Flutter'ın çağırdığıyla BİREBİR (sözleşme). Handler yalnızca servisi çağırır.
module.exports = defineModule('wallet', '', [
  {
    method: 'get',
    path: '/me/billing',
    summary: 'BillingOverview: plan = premium entitlement etkinse "pro" değilse "free" (deps.entitlement',
    auth: 'required',
    response: GetMeBillingResponse,
    handler: ({ user, params, query, body, deps }) => deps.wallet.getMeBilling(user, { ...params, ...query, ...body }),
  },
  {
    method: 'get',
    path: '/billing/products',
    summary: 'Etkin ürünler sort_order ASC: yıllık, aylık, 100 / 500 / 1500 token. title user.locale. pr',
    auth: 'required',
    response: ListBillingProductsResponse,
    handler: ({ user, params, query, body, deps }) => deps.wallet.listBillingProducts(user, { ...params, ...query, ...body }),
  },
  {
    method: 'post',
    path: '/billing/purchases',
    summary: 'RevenueCat SDK satın almayı bitirdikten sonra çağrılır. product_id billing_products\'ta yok',
    auth: 'required',
    rateLimit: { windowMs: 60000, max: 10 },
    request: { body: CreateBillingPurchasesBody },
    response: CreateBillingPurchasesResponse,
    handler: ({ user, params, query, body, deps }) => deps.wallet.createBillingPurchases(user, { ...params, ...query, ...body }),
  },
  {
    method: 'post',
    path: '/billing/restore',
    summary: 'Geri yükle: syncFromRevenueCat(user), cüzdanda last_restore_at = NOW(3) → güncel BillingOv',
    auth: 'required',
    rateLimit: { windowMs: 60000, max: 5 },
    request: { body: RestoreBillingBody },
    response: RestoreBillingResponse,
    handler: ({ user, params, query, body, deps }) => deps.wallet.restoreBilling(user, { ...params, ...query, ...body }),
  },
]);
