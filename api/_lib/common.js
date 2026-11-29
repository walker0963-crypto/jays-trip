// 공통 도구: 키 확인, 응답, 간단한 호출 제한, 외부 API 호출
// 키는 모두 Vercel 환경 변수에서 읽습니다. 코드나 앱 화면에는 키가 들어가지 않아요.

export const env = (k) => (process.env[k] || '').trim();

export const keys = () => ({
  youtube: env('YOUTUBE_API_KEY'),
  kakao: env('KAKAO_REST_KEY'),
  naverId: env('NAVER_CLIENT_ID'),
  naverSecret: env('NAVER_CLIENT_SECRET'),
  tour: env('TOURAPI_KEY'),
  anthropic: env('ANTHROPIC_API_KEY'),
});

export function send(res, status, body) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).send(JSON.stringify(body));
}

// 간단한 호출 제한(IP당 하루 N회). 서버 인스턴스마다 따로 세기 때문에 대략적인 보호용이에요.
// 정식 서비스에서는 로그인 사용자 기준으로 DB에 세야 합니다.
const hits = new Map();
export function overLimit(req, name) {
  const limit = Number(env('DAILY_LIMIT') || 40);
  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'x').split(',')[0].trim();
  const day = new Date().toISOString().slice(0, 10);
  const k = `${name}:${ip}:${day}`;
  const n = (hits.get(k) || 0) + 1;
  hits.set(k, n);
  if (hits.size > 5000) hits.clear();
  return n > limit;
}

export async function getJSON(url, opts = {}, ms = 8000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { ...opts, signal: ctl.signal });
    const text = await r.text();
    let data = null;
    try { data = JSON.parse(text); } catch (e) { data = null; }
    return { ok: r.ok, status: r.status, data, text };
  } catch (e) {
    return { ok: false, status: 0, data: null, text: String(e) };
  } finally {
    clearTimeout(t);
  }
}

// ---------- 카카오 로컬 ----------
const KAKAO_CAT = { FD6: 'food', CE7: 'cafe', AT4: 'culture', CT1: 'culture', MT1: 'shopping', AD5: 'indoor', PK6: 'indoor' };

export function catFromKakao(doc) {
  if (KAKAO_CAT[doc.category_group_code]) return KAKAO_CAT[doc.category_group_code];
  const c = doc.category_name || '';
  if (/공원|산|해수욕장|해변|자연|숲|계곡|폭포|오름/.test(c)) return 'nature';
  if (/박물관|미술관|궁|사찰|유적|관광/.test(c)) return 'culture';
  if (/카페/.test(c)) return 'cafe';
  if (/음식|식당/.test(c)) return 'food';
  if (/쇼핑|시장|백화점/.test(c)) return 'shopping';
  return 'indoor';
}

export async function kakaoKeyword(key, query, size = 5) {
  const u = new URL('https://dapi.kakao.com/v2/local/search/keyword.json');
  u.searchParams.set('query', query);
  u.searchParams.set('size', String(size));
  const r = await getJSON(u, { headers: { Authorization: `KakaoAK ${key}` } });
  if (!r.ok) return { error: `${r.status} ${r.data?.message || r.data?.errorType || ''}`.trim(), docs: [] };
  return { docs: r.data?.documents || [] };
}

export async function kakaoNearestStation(key, lat, lng) {
  const u = new URL('https://dapi.kakao.com/v2/local/search/category.json');
  u.searchParams.set('category_group_code', 'SW8');
  u.searchParams.set('x', String(lng));
  u.searchParams.set('y', String(lat));
  u.searchParams.set('radius', '2000');
  u.searchParams.set('sort', 'distance');
  u.searchParams.set('size', '1');
  const r = await getJSON(u, { headers: { Authorization: `KakaoAK ${key}` } });
  const d = r.data?.documents?.[0];
  return d ? { name: d.place_name, meters: Number(d.distance) || null } : null;
}

export function placeFromKakao(doc) {
  const addr = doc.road_address_name || doc.address_name || '';
  const parts = addr.split(' ');
  return {
    kakaoId: doc.id,
    name: doc.place_name,
    category: doc.category_name,
    cat: catFromKakao(doc),
    address: addr,
    area: parts.slice(0, 2).join(' '),
    phone: doc.phone || '',
    lat: Number(doc.y),
    lng: Number(doc.x),
    placeUrl: doc.place_url || '',
  };
}

// ---------- 네이버 지역 검색 (NAVER API HUB) ----------
// 키: 네이버 클라우드 플랫폼 > NAVER API HUB 에서 만든 Application의 Client ID / Client Secret
const NAVER_BASE = () => env('NAVER_API_BASE') || 'https://naverapihub.apigw.ntruss.com/search/v1/local';
const stripTags = (s) => String(s || '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
const toDeg = (v) => { const n = Number(v); return Math.abs(n) > 1000 ? n / 1e7 : n; };

function catFromNaver(c) {
  c = String(c || '');
  if (/카페|커피|디저트|베이커리/.test(c)) return 'cafe';
  if (/음식|식당|요리|한식|양식|일식|중식|분식|주점|고기|국수|칼국수|해물/.test(c)) return 'food';
  if (/공원|해수욕장|해변|산|자연|숲|계곡|폭포|오름|섬/.test(c)) return 'nature';
  if (/박물관|미술관|궁|사찰|유적|관광|명소|전시/.test(c)) return 'culture';
  if (/쇼핑|시장|백화점|상가/.test(c)) return 'shopping';
  return 'indoor';
}

export async function naverLocal(k, query, size = 5) {
  const u = new URL(NAVER_BASE());
  u.searchParams.set('query', query);
  u.searchParams.set('display', String(Math.min(5, size)));
  u.searchParams.set('start', '1');
  u.searchParams.set('sort', 'random');
  u.searchParams.set('format', 'json');
  const r = await getJSON(u, { headers: { 'X-NCP-APIGW-API-KEY-ID': k.naverId, 'X-NCP-APIGW-API-KEY': k.naverSecret } });
  if (!r.ok) return { error: `naver ${r.status} ${r.data?.errorMessage || r.data?.error?.message || r.data?.message || ''}`.trim(), places: [] };
  const places = (r.data?.items || []).map((it) => {
    const name = stripTags(it.title);
    const addr = it.roadAddress || it.address || '';
    let h = 0; for (const ch of name + addr) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return {
      kakaoId: 'n' + h.toString(36),
      name,
      category: (it.category || '').replace(/>/g, ' > '),
      cat: catFromNaver(it.category),
      address: addr,
      area: addr.split(' ').slice(0, 2).join(' '),
      phone: it.telephone || '',
      lat: toDeg(it.mapy),
      lng: toDeg(it.mapx),
      placeUrl: `https://map.naver.com/p/search/${encodeURIComponent(name + ' ' + addr.split(' ').slice(0, 3).join(' '))}`,
      provider: 'naver',
    };
  });
  return { places };
}

// 장소 검색: 네이버 키가 있으면 네이버, 없으면 카카오를 씁니다.
export function placeProvider(k) {
  if (k.naverId && k.naverSecret) return 'naver';
  if (k.kakao) return 'kakao';
  return '';
}
export async function searchPlace(k, query, size = 3) {
  const p = placeProvider(k);
  if (p === 'naver') return naverLocal(k, query, size);
  if (p === 'kakao') {
    const { docs, error } = await kakaoKeyword(k.kakao, query, size);
    return { error, places: docs.map((d) => ({ ...placeFromKakao(d), provider: 'kakao' })) };
  }
  return { error: 'no provider', places: [] };
}

// ---------- 링크 미리보기 이미지 ----------
// 게시물의 대표 이미지(og:image, 유튜브 썸네일)를 서버가 받아 data URL로 돌려줍니다.
// 인스타그램 이미지 주소는 서명이 붙어 며칠 뒤 만료되므로, 앱에는 주소가 아니라 이미지 자체를 저장해요.
export async function fetchImageData(imgUrl, maxBytes = 2_500_000) {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 6000);
    const r = await fetch(imgUrl, { signal: ctl.signal, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; JaysTripBot/1.0)' } });
    clearTimeout(t);
    const type = (r.headers.get('content-type') || '').split(';')[0];
    if (!r.ok || !/^image\/(jpeg|png|webp|gif)$/.test(type)) return '';
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > maxBytes) return '';
    return `data:${type};base64,${buf.toString('base64')}`;
  } catch (e) {
    return '';
  }
}

export function youtubeIdOf(u) {
  try {
    const x = new URL(u);
    if (/youtu\.be$/.test(x.hostname)) return x.pathname.slice(1).split('/')[0];
    if (/youtube\.com$/.test(x.hostname)) {
      if (x.searchParams.get('v')) return x.searchParams.get('v');
      const m = x.pathname.match(/\/(shorts|embed|live)\/([\w-]{6,})/);
      if (m) return m[2];
    }
  } catch (e) {}
  return null;
}

export function ogImageOf(html) {
  const tag = html.match(/<meta[^>]+(?:property|name)=["'](?:og:image|og:image:url|twitter:image)["'][^>]*>/i)?.[0];
  const v = tag?.match(/content=["']([^"']*)["']/i)?.[1] || '';
  return v.replace(/&amp;/g, '&');
}

export async function previewImageUrl(url) {
  const yid = youtubeIdOf(url);
  if (yid) return `https://i.ytimg.com/vi/${yid}/hqdefault.jpg`;
  const r = await getJSON(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; JaysTripBot/1.0)', 'Accept-Language': 'ko,en;q=0.8' }, redirect: 'follow' }, 6000);
  return r.text ? ogImageOf(r.text.slice(0, 400000)) : '';
}
