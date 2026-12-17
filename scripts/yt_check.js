'use strict';

// Sunucunun YouTube altyazısına ulaşıp ulaşamadığını gösterir (tanı).
// Kullanım: node scripts/yt_check.js <video_id>
const id = process.argv[2] || 'hUYP14z7zOQ';

(async () => {
  const r = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip' },
    body: JSON.stringify({ context: { client: { clientName: 'ANDROID', clientVersion: '20.10.38', androidSdkVersion: 34, hl: 'en' } }, videoId: id }),
  });
  const j = await r.json();
  const tracks = j?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
  console.log('mobil yol:', r.status, j?.playabilityStatus?.status, j?.playabilityStatus?.reason ?? '', 'altyazı sayısı:', tracks.length);
  if (tracks[0]) {
    const c = await fetch(tracks[0].baseUrl.replace('&fmt=srv3', ''));
    const t = await c.text();
    console.log('altyazı indirme:', c.status, 'uzunluk:', t.length);
  }
})().catch((e) => console.log('hata:', e.message));
