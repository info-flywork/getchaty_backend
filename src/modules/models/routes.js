'use strict';

const { defineModule } = require('../../core/route');
const { ListModelsResponse } = require('./schemas');

// Yollar Flutter'ın çağırdığıyla BİREBİR (sözleşme). Handler yalnızca servisi çağırır.
module.exports = defineModule('models', '', [
  {
    method: 'get',
    path: '/models',
    summary: 'Etkin yapay zekâ modelleri (katalog küçük: sayfalama yok, next_cursor: null)',
    auth: 'required',
    response: ListModelsResponse,
    handler: ({ user, res, deps }) => {
      // public-static: dile göre değişir → Vary ile paylaşımlı önbellek karışmaz
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.setHeader('Vary', 'Authorization');
      return deps.models.listModels(user);
    },
  },
]);
