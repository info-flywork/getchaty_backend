'use strict';

const { z } = require('zod');
const { defineModule } = require('../../core/route');

const Item = z.object({
  id: z.string(),
  kind: z.string(),
  status: z.enum(['done', 'failed']),
  title: z.string(),
  chat_id: z.string().nullable(),
  media_id: z.string().nullable(),
  created_at: z.string(),
  read: z.boolean(),
});

// Bildirimler ekranı (zil): biten stüdyo işleri + okunmamış sayısı
module.exports = defineModule('inbox', '/notifications', [
  {
    method: 'get',
    path: '',
    summary: 'Bildirimler: son biten işler ve okunmamış sayısı',
    auth: 'required',
    response: z.object({ items: z.array(Item), unread: z.number().int() }),
    handler: ({ user, deps }) => deps.inbox.list(user),
  },
  {
    method: 'post',
    path: '/seen',
    summary: 'Tüm bildirimleri okundu yap',
    auth: 'required',
    response: z.object({ unread: z.number().int() }),
    handler: ({ user, deps }) => deps.inbox.markSeen(user),
  },
]);
