/* 우리집 가족 대시보드 · @twoai_mom
   서비스 워커 (PWA 설치 + 오프라인 대비)
   - index.html 을 고치면 아래 VERSION 을 올려 주세요. 예전 캐시는 activate 에서 지워집니다.
   - 페이지 이동(navigate)은 네트워크 우선 → 항상 최신 화면, 오프라인일 때만 캐시로 대체
   - 그 밖의 같은 출처 파일은 캐시 우선 → 빠르게 뜸
   - 날씨(Open-Meteo)·클라우드 동기화(Firebase) 같은 외부 요청은 그대로 통과
*/
const VERSION = 'v36';
const CACHE = 'family-dash-' + VERSION;
const CORE = [
  './',
  './index.html',
  './ipad.html',
  './weather.json',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png',
  './vendor/qrcode.js',
  './fonts/Pretendard-Regular.woff2',
  './fonts/Pretendard-SemiBold.woff2',
  './fonts/Pretendard-Bold.woff2',
  './fonts/OwnglyphBerryRyeowon.woff2',
  './audio/start_letsgo.mp3',
  './audio/start_start.mp3',
  './audio/start_go.mp3',
  './audio/start_go2.mp3',
  './audio/start_restart.mp3',
  './audio/cheer_hurry.mp3',
  './audio/cheer_fight.mp3',
  './audio/cheer_spurt.mp3',
  './audio/end_timeup.mp3',
  './audio/end_finish.mp3',
  './audio/done_clear.mp3',
  './audio/done_good.mp3',
  './audio/done_best.mp3',
  './audio/done_perfect.mp3',
  './audio/done_allclear.mp3',
  './audio/mom_pickup_30.mp3',
  './audio/mom_drop_10.mp3',
  './audio/mom_alert.mp3',
  './audio/pre_mission.mp3'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(CORE))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith('family-dash-') && key !== CACHE)
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return; // 날씨 API 등 외부 요청은 그대로 통과

  // 0) 날씨 JSON(weather.json): 항상 최신 파일 — network-first + cache bypass, 오프라인일 때만 마지막 캐시
  if (/\/weather\.json$/i.test(url.pathname)) {
    event.respondWith(
      (async () => {
        try {
          const fresh = await fetch(req.url, { cache: 'no-store' });
          if (fresh && fresh.ok) {
            const cache = await caches.open(CACHE);
            cache.put('./weather.json', fresh.clone());
            return fresh;
          }
          throw new Error('HTTP ' + (fresh ? fresh.status : 0));
        } catch (err) {
          const cache = await caches.open(CACHE);
          const hit = await cache.match('./weather.json', { ignoreSearch: true });
          return hit || Response.error();
        }
      })()
    );
    return;
  }

  // 1) 페이지 이동: 네트워크 우선, 실패하면 캐시
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const fresh = await fetch(req);
          if (fresh && fresh.ok) {
            const cache = await caches.open(CACHE);
            cache.put('./index.html', fresh.clone());
          }
          return fresh;
        } catch (err) {
          const cache = await caches.open(CACHE);
          const hit = (await cache.match('./index.html')) || (await cache.match('./'));
          return hit || Response.error();
        }
      })()
    );
    return;
  }

  // 2) 그 밖의 같은 출처 파일: 캐시 우선 → 없으면 네트워크 후 저장
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      try {
        const fresh = await fetch(req);
        if (fresh && fresh.ok && fresh.type === 'basic') {
          cache.put(req, fresh.clone());
        }
        return fresh;
      } catch (err) {
        return hit || Response.error();
      }
    })()
  );
});
