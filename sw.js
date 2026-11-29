const CACHE='jays-trip-v7';
const ASSETS=['./','./index.html','./manifest.webmanifest','./icon.svg','./icon-192.png','./icon-512.png','./img/bukchon.webp','./img/busan-centum.webp','./img/busan-gamcheon.webp','./img/busan-gwangalli.webp','./img/busan-haeundae.webp','./img/busan-huinnyeoul.webp','./img/busan-market.webp','./img/busan-museum.webp','./img/craft-museum.webp','./img/ddp.webp','./img/gangneung-anmok.webp','./img/gangneung-gyeongpo.webp','./img/gangneung-market.webp','./img/gangneung-ojukheon.webp','./img/gwangjang.webp','./img/gyeongbokgung.webp','./img/hangang.webp','./img/ikseon.webp','./img/jeju-aewol.webp','./img/jeju-aquaplanet.webp','./img/jeju-dongmun.webp','./img/jeju-hyeopjae.webp','./img/jeju-osulloc.webp','./img/jeju-seongsan.webp','./img/jeju-seopjikoji.webp','./img/museum.webp','./img/myeongdong.webp','./img/n-seoul-tower.webp','./img/seongsu-cafe.webp','./img/seoul-forest.webp','./img/starfield.webp'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const req=e.request,url=new URL(req.url);
  if(req.method!=='GET'||url.origin!==location.origin||url.pathname.startsWith('/api/'))return;
  // 앱 화면(HTML)은 네트워크 먼저: 새로 배포하면 바로 반영되고, 오프라인이면 저장본을 씁니다.
  if(req.mode==='navigate'||url.pathname.endsWith('.html')){
    e.respondWith(fetch(req).then(res=>{const copy=res.clone();caches.open(CACHE).then(c=>c.put('./index.html',copy));return res}).catch(()=>caches.match('./index.html')));
    return;
  }
  e.respondWith(caches.match(req).then(r=>r||fetch(req).then(res=>{const copy=res.clone();caches.open(CACHE).then(c=>c.put(req,copy));return res}).catch(()=>caches.match('./index.html'))));
});
