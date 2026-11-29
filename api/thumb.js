// POST /api/thumb  { url } → { thumb: 'data:image/...' | '' }
// 바구니에 담은 링크의 대표 이미지를 가져옵니다. 키가 필요 없어요.
import { send, overLimit, previewImageUrl, fetchImageData } from './_lib/common.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  if (overLimit(req, 'thumb')) return send(res, 429, { thumb: '' });
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
  const url = String(body.url || '').slice(0, 2000);
  if (!/^https?:\/\//i.test(url)) return send(res, 400, { thumb: '' });
  const img = await previewImageUrl(url);
  const thumb = img ? await fetchImageData(img) : '';
  send(res, 200, { thumb });
}
