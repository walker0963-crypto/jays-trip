// POST /api/detail
// 받는 값: { name, lat, lng }  (사용자가 확정한 장소)
// 돌려주는 값: { hours, closed, price, station, source, checkedAt }
//
// 영업시간·휴무·요금은 한국관광공사 TourAPI(국문 관광정보 서비스) 공식 데이터에서만 가져옵니다.
// 찾지 못하면 비워 두고, 앱은 "정보 없음 · 방문 전 확인"을 보여 줘요. AI는 여기서 쓰지 않습니다.

import { keys, send, overLimit, getJSON, kakaoNearestStation, env } from './_lib/common.js';

const TOUR_BASE = () => env('TOURAPI_BASE') || 'https://apis.data.go.kr/B551011/KorService2';

const norm = (s) => String(s || '').replace(/\(.*?\)|\s+/g, '').toLowerCase();
const clean = (s) =>
  String(s || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim();

async function tour(op, params, key) {
  const u = new URL(`${TOUR_BASE()}/${op}`);
  u.searchParams.set('serviceKey', key);
  u.searchParams.set('MobileOS', 'ETC');
  u.searchParams.set('MobileApp', 'JaysTrip');
  u.searchParams.set('_type', 'json');
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, String(v));
  const r = await getJSON(u, {}, 7000);
  if (!r.data) return { error: r.status || 'no json', items: [] };
  let items = r.data?.response?.body?.items?.item || [];
  if (!Array.isArray(items)) items = [items];
  return { items };
}

// 관광 타입별로 영업시간·휴무·요금 필드 이름이 달라요.
const FIELDS = {
  12: { hours: ['usetime'], closed: ['restdate'], price: [] }, // 관광지
  14: { hours: ['usetimeculture'], closed: ['restdateculture'], price: ['usefee'] }, // 문화시설
  15: { hours: ['playtime'], closed: [], price: ['usetimefestival'] }, // 축제
  28: { hours: ['usetimeleports'], closed: ['restdateleports'], price: ['usefeeleports'] }, // 레포츠
  38: { hours: ['opentime'], closed: ['restdateshopping'], price: [] }, // 쇼핑
  39: { hours: ['opentimefood'], closed: ['restdatefood'], price: [], menu: ['firstmenu'] }, // 음식점
};
const pick = (item, list) => list.map((f) => clean(item[f])).filter(Boolean).join('\n');

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  if (overLimit(req, 'detail')) return send(res, 429, { error: '오늘 조회 횟수를 다 썼어요.' });
  const k = keys();
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
  const name = String(body.name || '').slice(0, 80);
  const lat = Number(body.lat), lng = Number(body.lng);
  if (!name || !isFinite(lat) || !isFinite(lng)) return send(res, 400, { error: 'name, lat, lng가 필요해요.' });

  const out = { hours: '', closed: '', price: '', menu: '', station: null, source: '', checkedAt: new Date().toISOString().slice(0, 10), notes: [] };

  if (k.kakao) out.station = await kakaoNearestStation(k.kakao, lat, lng);

  if (!k.tour) {
    out.notes.push('TOURAPI_KEY 없음');
    return send(res, 200, out);
  }

  // 1) 좌표 근처 300m 안의 관광정보에서 이름이 맞는 곳을 찾습니다.
  const near = await tour('locationBasedList2', { mapX: lng, mapY: lat, radius: 300, arrange: 'E', numOfRows: 20, pageNo: 1 }, k.tour);
  if (near.error) out.notes.push(`TourAPI 위치 검색 실패(${near.error})`);
  const n = norm(name);
  const hit = near.items.find((it) => {
    const t = norm(it.title);
    return t && (t.includes(n) || n.includes(t));
  });
  if (!hit) {
    out.notes.push('TourAPI에 등록된 정보 없음');
    return send(res, 200, out);
  }

  // 2) 소개정보에서 영업시간·휴무·요금을 읽습니다.
  const intro = await tour('detailIntro2', { contentId: hit.contentid, contentTypeId: hit.contenttypeid }, k.tour);
  const item = intro.items[0];
  const f = FIELDS[hit.contenttypeid];
  if (item && f) {
    out.hours = pick(item, f.hours);
    out.closed = pick(item, f.closed);
    out.price = pick(item, f.price);
    out.menu = pick(item, f.menu || []);
  }
  out.source = `한국관광공사 TourAPI · ${clean(hit.title)}`;
  out.contentId = hit.contentid;
  return send(res, 200, out);
}
