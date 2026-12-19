'use strict';

const { z } = require('zod');

const REASONS = ['sexual', 'violence', 'hate', 'harassment', 'self_harm', 'minors', 'ip', 'spam', 'other'];

// POST /reports
const CreateReportBody = z.object({
  target_type: z.enum(['media', 'message', 'share']),
  target_id: z.string().min(1).max(64),
  reason: z.enum(REASONS),
  note: z.string().max(1000).nullish(),
}).strict();

const CreateReportResponse = z.object({ id: z.string(), status: z.literal('received') });

// GET /s/:token/report?reason=…  (paylaşım sayfasındaki "Rapor et" bağlantısı; betiksiz)
const ShareReportParams = z.object({ token: z.string().min(1).max(64) });
const ShareReportQuery = z.object({ reason: z.enum(REASONS).optional() });

module.exports = { REASONS, CreateReportBody, CreateReportResponse, ShareReportParams, ShareReportQuery };
