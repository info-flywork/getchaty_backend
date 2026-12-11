'use strict';

// Saatlik: başarısız / iptal işlerin yarım CDN dosyalarını siler, iade edilmemiş işleri iade eder
exports.jobs = [
  { name: 'studio-orphans', everyMs: 3_600_000, run: (deps) => deps.studio.cleanupFailed() },
];
