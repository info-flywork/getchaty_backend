'use strict';

const { defineModule } = require('../../core/route');
const { GetMeBootstrapResponse, GetHomeResponse } = require('./schemas');

// Yollar Flutter'ın çağırdığıyla BİREBİR (sözleşme). Handler yalnızca servisi çağırır.
module.exports = defineModule('home', '', [
  {
    method: 'get',
    path: '/me/bootstrap',
    summary: 'Açılış: profil + plan + haklar + yapılandırma tek istekte',
    auth: 'required',
    response: GetMeBootstrapResponse,
    handler: ({ user, deps }) => deps.home.getMeBootstrap(user),
  },
  {
    method: 'get',
    path: '/home',
    summary: 'Ana ekran: modeller, asistanlar, son sohbetler, görev şablonları tek istekte',
    auth: 'required',
    response: GetHomeResponse,
    handler: ({ user, deps }) => deps.home.getHome(user),
  },
]);
