// 공통 도구: 키 확인, 응답, 간단한 호출 제한, 외부 API 호출
// 키는 모두 Vercel 환경 변수에서 읽습니다. 코드나 앱 화면에는 키가 들어가지 않아요.

export const env = (k) => (process.env[k] || '').trim();

export const keys = () => ({
  youtube: env('YOUTUBE_API_KEY'),
  kakao: env('KAKAO_REST_KEY'),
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
