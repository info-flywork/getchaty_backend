'use strict';

const { defineModule } = require('../../core/route');
const { FileItem } = require('./schemas');

// Yollar Flutter'ın çağırdığıyla BİREBİR (sözleşme). Handler yalnızca servisi çağırır.
module.exports = defineModule('files', '', [
  {
    method: 'post',
    path: '/files',
    summary: 'Belge / ses yükle (multipart: file, kind?) — içerikten tür tespiti, metin çıkarımı, CDN',
    auth: 'required',
    status: 201,
    rateLimit: { windowMs: 60_000, max: 20 },
    response: FileItem,
    handler: ({ user, req, deps }) => deps.files.upload(user, req),
  },
]);
