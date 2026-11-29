// GET /api/health : 키가 들어갔는지, 장소 검색이 되는지 점검합니다. 키 값은 보여 주지 않아요.
import { keys, send, searchPlace, placeProvider } from './_lib/common.js';

export default async function handler(req, res) {
  const k = keys();
  const out = {
    keys: {
      NAVER_CLIENT_ID: !!k.naverId, NAVER_CLIENT_SECRET: !!k.naverSecret, KAKAO_REST_KEY: !!k.kakao,
      YOUTUBE_API_KEY: !!k.youtube, TOURAPI_KEY: !!k.tour, ANTHROPIC_API_KEY: !!k.anthropic,
    },
    placeSearch: placeProvider(k) || '없음',
    test: null,
  };
  if (out.placeSearch !== '없음') {
    const r = await searchPlace(k, '속초 옛날수제비', 1);
    out.test = r.error ? { ok: false, error: r.error } : { ok: true, sample: r.places[0] ? `${r.places[0].name} · ${r.places[0].address}` : '(결과 없음)' };
  }
  send(res, 200, out);
}
