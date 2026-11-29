// GET /api/health : 키가 들어갔는지, 카카오 검색이 되는지 점검합니다. 키 값은 보여 주지 않아요.
import { keys, send, kakaoKeyword } from './_lib/common.js';

export default async function handler(req, res) {
  const k = keys();
  const out = {
    keys: { KAKAO_REST_KEY: !!k.kakao, YOUTUBE_API_KEY: !!k.youtube, TOURAPI_KEY: !!k.tour, ANTHROPIC_API_KEY: !!k.anthropic },
    kakao: null,
  };
  if (k.kakao) {
    const r = await kakaoKeyword(k.kakao, '경복궁', 1);
    out.kakao = r.error ? { ok: false, error: r.error } : { ok: true, sample: r.docs[0]?.place_name || '(결과 없음)' };
  }
  send(res, 200, out);
}
