// POST /api/analyze
// 받는 값: { mode: 'link' | 'photo', url?: string, image?: 'data:image/jpeg;base64,...' }
// 돌려주는 값: { demo, candidates: [...], clues, steps }
//
// 순서
// 1) 링크면 글자 단서를 먼저 모읍니다 (유튜브는 YouTube API, 그 외는 공개 미리보기).
// 2) 단서에서 바로 장소 이름을 뽑아 카카오에서 검색합니다. 여기서 찾으면 AI를 부르지 않아요.
// 3) 못 찾았거나 캡처 이미지면 그때만 Claude를 불러 장소 후보를 읽게 합니다.
// AI는 "어디인지"만 추정합니다. 영업시간·요금은 /api/detail 이 공식 데이터에서 가져와요.

import { keys, send, overLimit, getJSON, searchPlace, placeProvider, env, fetchImageData, ogImageOf } from './_lib/common.js';

export const config = { maxDuration: 30 };

const GENERIC = new Set(('맛집 카페 여행 추천 데이트 일상 먹스타그램 맛스타그램 카페투어 카페스타그램 여행스타그램 국내여행 주말여행 ' +
  '여행지추천 핫플 핫플레이스 브이로그 vlog 데일리 맞팔 좋아요 소통 리뷰 서울 부산 제주 제주도 강릉 서울맛집 부산맛집 제주맛집 ' +
  '강릉맛집 서울카페 부산카페 제주카페 강릉카페 travel korea food cafe reels shorts youtube instagram').split(' '));

function youtubeId(u) {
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

async function youtubeClues(id, k) {
  if (k.youtube) {
    const u = new URL('https://www.googleapis.com/youtube/v3/videos');
    u.searchParams.set('part', 'snippet,recordingDetails');
    u.searchParams.set('id', id);
    u.searchParams.set('key', k.youtube);
    const r = await getJSON(u);
    const it = r.data?.items?.[0];
    if (it) {
      const s = it.snippet || {};
      return {
        source: 'YouTube Data API',
        title: s.title || '',
        text: [s.title, s.description, (s.tags || []).map((t) => '#' + t).join(' ')].filter(Boolean).join('\n'),
        location: it.recordingDetails?.locationDescription || '',
        image: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      };
    }
  }
  // 키가 없어도 제목은 무료 oEmbed로 받을 수 있어요.
  const r = await getJSON(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent('https://www.youtube.com/watch?v=' + id)}`);
  if (r.data?.title) return { source: 'YouTube oEmbed', title: r.data.title, text: r.data.title, location: '', image: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` };
  return null;
}

function metaContent(html, name) {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*>`, 'i');
  const tag = html.match(re)?.[0];
  const v = tag?.match(/content=["']([^"']*)["']/i)?.[1];
  return v ? decodeEntities(v) : '';
}

// 인스타그램 미리보기는 한글을 &#xc18d; 같은 숫자 코드로 보내요. 원래 글자로 되돌립니다.
export function decodeEntities(v) {
  return String(v || '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
}

async function pageClues(url) {
  const r = await getJSON(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; JaysTripBot/1.0)', 'Accept-Language': 'ko,en;q=0.8' },
    redirect: 'follow',
  }, 6000);
  if (!r.ok || !r.text) return null;
  const html = r.text.slice(0, 400000);
  const title = metaContent(html, 'og:title') || decodeEntities(html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] || '');
  const desc = metaContent(html, 'og:description') || metaContent(html, 'description');
  const image = ogImageOf(html);
  const text = [title, desc].filter(Boolean).join('\n').trim();
  if (!text || /log ?in|로그인/i.test(title) && !desc) return null;
  return { source: '공개 미리보기', title, text, location: '', image };
}

// 글에서 지역 이름을 뽑습니다: "속초 <옛날수제비>"의 속초, #속초맛집·#속초여행의 속초 등
export function regionsFromText(text) {
  // 인스타 미리보기 제목은 '계정 이름 : "캡션"' 형태라 계정 이름(예: 서울맛집 강릉맛집)은 빼고 캡션만 봅니다.
  const ci = text.indexOf(': "');
  if (ci >= 0 && ci < 200) text = text.slice(ci + 3);
  // "속초 <가게>"처럼 가게 이름에 붙은 지역이 있으면 그것만 씁니다.
  const strong = new Set();
  for (const m of text.matchAll(/([가-힣]{2,4})\s*[<〈《][^>〉》\n]{2,24}[>〉》]/g)) strong.add(m[1]);
  if (strong.size) return [...strong].slice(0, 3);
  const out = new Set();
  for (const m of text.matchAll(/#([가-힣]{2,4}?)(?:맛집|카페|여행|여행코스|가볼만한곳|핫플|데이트|바다)(?![가-힣])/g)) out.add(m[1]);
  for (const m of text.matchAll(/(서울|부산|제주|강릉|속초|여수|경주|전주|대구|대전|광주|인천|수원|양양|통영|춘천|포항|남해|거제|군산|목포|가평|평창|울산|애월|성수|홍대|을지로|해운대)/g)) out.add(m[1]);
  return [...out].filter((r) => !/^(로컬|국내|해외|주말|오늘|찐|감성|칼국수)$/.test(r)).slice(0, 4);
}

// 글자에서 장소 이름 후보를 규칙으로 뽑습니다. (📍줄, 괄호·따옴표, 해시태그)
export function namesFromText(text, location) {
  const out = [];
  const add = (s) => {
    s = String(s || '').replace(/[#📍]/g, '').replace(/\s+/g, ' ').trim();
    if (s.length < 2 || s.length > 30) return;
    if (GENERIC.has(s.toLowerCase())) return;
    if (/^instagram|^youtube|^tiktok/i.test(s)) return;
    if (!out.includes(s)) out.push(s);
  };
  if (location) add(location);
  // 지역 <가게이름>, 지역 [가게이름] 형식: "속초 <옛날수제비>" → "속초 옛날수제비", "옛날수제비"
  for (const m of text.matchAll(/([가-힣]{2,6})?\s*[<〈《]([^>〉》\n]{2,24})[>〉》]/g)) { if (m[1]) add(`${m[1]} ${m[2]}`); add(m[2]); }
  for (const m of text.matchAll(/📍\s*([^\n|#,·]{2,30})/g)) { add(m[1].split(/\s/)[0]); add(m[1]); }
  for (const m of text.matchAll(/(?:장소|위치|가게|상호|매장)\s*[:：]\s*([^\n|#,]{2,30})/g)) add(m[1]);
  for (const m of text.matchAll(/[\[「『【]([^\]」』】\n]{2,24})[\]」』】]/g)) add(m[1]);
  // 해시태그는 '속초맛집'처럼 지역+업종 조합이 많아서 그런 태그는 건너뜁니다.
  for (const m of text.matchAll(/#([0-9A-Za-z가-힣_]{2,24})/g)) { const t = m[1]; if (/(맛집|카페|여행|코스|투어|추천|스타그램|데이트|여행지|핫플)$/.test(t) && t.length <= 8) continue; add(t.replace(/_/g, ' ')); }
  return out.slice(0, 7);
}

const norm = (s) => String(s || '').replace(/\s+/g, '').toLowerCase();

let lastKakaoError = '';
async function searchNames(k, names, reason, regions = []) {
  const found = [];
  for (const q of names) {
    const { places, error } = await searchPlace(k, q, 3);
    if (error) { lastKakaoError = error; break; }
    for (const p of places) {
      const strong = norm(p.name).includes(norm(q)) || norm(q).includes(norm(p.name));
      found.push({ ...p, query: q, confidence: strong ? 0.8 : 0.5, reason });
    }
    if (found.filter((f) => f.confidence >= 0.8).length >= 3) break;
  }
  // 게시물에 지역이 나오면 그 지역 주소인 곳을 올리고, 다른 지역은 뺍니다.
  if (regions.length) {
    const inRegion = (f) => regions.some((r) => f.address.includes(r) || f.name.includes(r));
    for (const f of found) f.confidence = Math.max(0.1, Math.min(0.95, f.confidence + (inRegion(f) ? 0.15 : -0.35)));
    if (found.some(inRegion)) for (let i = found.length - 1; i >= 0; i--) if (!inRegion(found[i])) found.splice(i, 1);
  }
  const seen = new Set();
  return found
    .sort((a, b) => b.confidence - a.confidence)
    .filter((f) => (seen.has(f.kakaoId) ? false : seen.add(f.kakaoId)))
    .slice(0, 5);
}

async function askClaude(k, text, image) {
  const content = [];
  if (image) {
    const m = String(image).match(/^data:(image\/(?:jpeg|png|webp|gif));base64,(.+)$/);
    if (m) content.push({ type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } });
  }
  content.push({
    type: 'text',
    text:
      '한국 여행 앱의 장소 식별 단계입니다. 아래 SNS 게시물(이미지와 글)에서 실제로 방문할 수 있는 장소를 찾아 주세요.\n' +
      '간판, 캡션, 해시태그, 위치 태그, 메뉴판, 자막을 근거로 삼으세요. 영업시간·요금은 절대 추정하지 마세요.\n' +
      '확실하지 않으면 지역과 업종만 적고 confidence를 낮게 주세요.\n' +
      'JSON만 출력: {"candidates":[{"name":"카카오맵에서 검색할 상호/장소명","area":"동네나 시·구","category":"카페|음식점|관광지|쇼핑|기타","confidence":0~1,"evidence":"근거 한 줄"}]} 최대 3개.\n\n' +
      '게시물 글:\n' + (text || '(글 없음)'),
  });
  const r = await getJSON('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': k.anthropic, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: env('ANTHROPIC_MODEL') || 'claude-haiku-5-5', max_tokens: 600, messages: [{ role: 'user', content }] }),
  }, 25000);
  if (!r.ok) return { error: `claude ${r.status}`, list: [] };
  const raw = (r.data?.content || []).map((c) => c.text || '').join('');
  const json = raw.match(/\{[\s\S]*\}/)?.[0];
  try {
    return { list: (JSON.parse(json).candidates || []).slice(0, 3) };
  } catch (e) {
    return { error: 'claude parse', list: [] };
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  if (overLimit(req, 'analyze')) return send(res, 429, { error: '오늘 분석 횟수를 다 썼어요. 내일 다시 시도해 주세요.' });

  const k = keys();
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
  const mode = body.mode === 'photo' ? 'photo' : 'link';
  const url = String(body.url || '').slice(0, 2000);
  const image = body.image ? String(body.image) : '';
  if (image.length > 4_000_000) return send(res, 413, { error: '이미지가 너무 커요.' });

  // 장소 검색 키(네이버 또는 카카오)가 없으면 장소 확정을 못 하므로 앱이 시뮬레이션으로 돌아가게 알려 줍니다.
  const provider = placeProvider(k);
  if (!provider) return send(res, 200, { demo: true, reason: '장소 검색 키 없음 (NAVER_CLIENT_ID/SECRET 또는 KAKAO_REST_KEY)' });
  const pname = provider === 'naver' ? '네이버' : '카카오';

  const steps = [];
  let clues = null;
  let thumbP = null;
  const reply = async (body) => send(res, 200, { ...body, thumb: thumbP ? await thumbP : '' });
  lastKakaoError = '';

  if (mode === 'link') {
    if (!/^https?:\/\//i.test(url)) return send(res, 400, { error: 'http(s) 링크가 필요해요.' });
    const yid = youtubeId(url);
    clues = yid ? await youtubeClues(yid, k) : await pageClues(url);
    steps.push(clues ? `${clues.source}에서 글을 읽음` : '링크에서 글을 읽지 못함(비공개·로그인 필요일 수 있음)');
    if (clues?.image) thumbP = fetchImageData(clues.image);

    if (clues) {
      const names = namesFromText(clues.text, clues.location);
      // 이름 표시가 없으면 제목 앞부분(예: "경복궁 - 위키백과" → "경복궁")도 후보로 써요.
      const head = String(clues.title || '').split(/\s[-|·:]\s|\s\|\s|｜/)[0].replace(/[#📍\[\]【】]/g, '').trim();
      if (head && head.length <= 30 && !names.includes(head)) names.push(head);
      if (names.length) {
        const regions = regionsFromText(clues.text);
        const found = await searchNames(k, names, regions.length ? `게시물 글 · 지역 ${regions.join(', ')}` : '게시물 글', regions);
        steps.push(lastKakaoError ? `${pname} 검색 실패(${lastKakaoError})` : `글에서 뽑은 이름 ${names.length}개로 ${pname} 검색 → ${found.length}곳`);
        if (found.some((f) => f.confidence >= 0.6)) {
          return reply({ demo: false, usedAI: false, candidates: found, clues: { title: clues.title, source: clues.source }, steps });
        }
      }
    }
  }

  if (!k.anthropic) {
    steps.push('ANTHROPIC_API_KEY 없음: 이미지·자유 문장 분석은 건너뜀');
    return reply({ demo: false, usedAI: false, candidates: [], clues: clues && { title: clues.title, source: clues.source }, steps });
  }
  if (mode === 'link' && !clues) {
    return reply({ demo: false, usedAI: false, candidates: [], clues: null, steps, hint: '캡처 이미지로 올리면 더 잘 찾아요.' });
  }

  const ai = await askClaude(k, clues?.text || '', mode === 'photo' ? image : '');
  steps.push(ai.error ? `AI 분석 실패(${ai.error})` : `AI가 후보 ${ai.list.length}개를 읽음`);
  const found = [];
  for (const c of ai.list) {
    const q = [c.name, c.area].filter(Boolean).join(' ');
    let { places } = await searchPlace(k, q, 2);
    if (!places.length && c.name) ({ places } = await searchPlace(k, c.name, 2));
    for (const p of places) {
      found.push({ ...p, query: q, confidence: Math.min(0.9, Number(c.confidence) || 0.5), reason: c.evidence || 'AI 추정' });
    }
  }
  const seen = new Set();
  const candidates = found.filter((f) => (seen.has(f.kakaoId) ? false : seen.add(f.kakaoId))).slice(0, 5);
  steps.push(`${pname} 검색 → ${candidates.length}곳`);
  return reply({ demo: false, usedAI: true, candidates, clues: clues && { title: clues.title, source: clues.source }, steps });
}
