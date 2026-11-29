# Jay's Trip: 설치형 웹앱(PWA) + AI 장소 분석

## 구조
- `index.html`: 앱 전체 (화면·로직·데이터)
- `api/analyze.js`: 링크·캡처에서 장소 후보를 찾는 서버 함수 (Vercel)
- `api/detail.js`: 확정된 장소의 영업시간·쉬는 날·요금, 가까운 역을 공식 데이터에서 가져오는 서버 함수
- `api/_lib/common.js`: 공통 도구 (밑줄로 시작하는 폴더는 Vercel이 함수로 만들지 않아요)
- `manifest.webmanifest`, `sw.js`: 설치·오프라인 지원. `/api/`는 캐시하지 않아요.

## 장소 분석 흐름
1. 유튜브 링크: YouTube Data API로 제목·설명·태그를 읽습니다. 키가 없으면 무료 oEmbed로 제목만 읽어요.
2. 그 밖의 링크: 공개 미리보기(og:title, og:description)를 읽습니다. 인스타그램은 대부분 로그인 벽 때문에 읽지 못해요.
3. 글에서 📍 표시, `지역 <가게>`, 괄호, 해시태그로 장소 이름을 뽑아 네이버 지역 검색(없으면 카카오)에서 찾습니다. 여기서 찾으면 AI를 부르지 않아요.
4. 못 찾았거나 캡처 이미지면 그때만 Claude가 간판·캡션을 읽어 후보를 냅니다.
5. 사용자가 "이곳"을 누르면 TourAPI에서 운영 정보를 가져옵니다. 없으면 "정보 없음 · 방문 전 확인"으로 표시해요. AI는 영업시간을 만들지 않습니다.

점검: `/api/health` 에서 어떤 키가 들어갔는지와 장소 검색 결과를 볼 수 있어요(키 값은 표시 안 함).

키가 하나도 없거나 서버 함수가 없는 곳(로컬 파일, Netlify Drop)에서는 자동으로 예전 시뮬레이션으로 동작합니다.

## Vercel 환경 변수 (Settings → Environment Variables)
| 이름 | 필수 | 용도 |
| --- | --- | --- |
| `NAVER_CLIENT_ID`, `NAVER_CLIENT_SECRET` | 장소 검색에 둘 중 하나 필수 | NAVER API HUB 지역 검색. 있으면 카카오보다 먼저 씁니다 |
| `KAKAO_REST_KEY` | 장소 검색에 둘 중 하나 필수 | 카카오 장소 검색, 가까운 역 (카카오맵 사용 설정 ON 필요) |
| `YOUTUBE_API_KEY` | 권장 | 유튜브 설명·태그 읽기 |
| `ANTHROPIC_API_KEY` | 권장 | 캡처 이미지·자유 문장 분석 |
| `TOURAPI_KEY` | 권장 | 영업시간·쉬는 날·요금 (공공데이터포털 "일반 인증키(Decoding)") |
| `ANTHROPIC_MODEL` | 선택 | 기본 `claude-haiku-5-5` |
| `DAILY_LIMIT` | 선택 | IP당 하루 분석 횟수, 기본 40 |
| `TOURAPI_BASE` | 선택 | 기본 `https://apis.data.go.kr/B551011/KorService2` |

키를 넣거나 바꾼 뒤에는 Deployments에서 Redeploy를 해야 적용됩니다.

## 휴대폰에 설치
주소 접속 → iPhone: Safari 공유 › 홈 화면에 추가 / Android: Chrome 메뉴 › 앱 설치

## 사진 출처
- 장소 사진 31장: 위키미디어 공용(CC0 / CC BY / CC BY-SA), 640×480으로 크롭·축소
- 작가·라이선스 목록: img/credits.json, 앱 안 사진 출처·라이선스 화면
- CC BY-SA 사진은 수정본도 같은 라이선스로 표기해야 하며, 출처 표기를 지우지 마세요.

## 디자인
- 기준 문서: MOBILE-DESIGN.md. 감사 결과: design-baseline.json
- 아이콘: Lucide (ISC) 일부를 index.html에 내장
- 글꼴: 나눔스퀘어라운드 (SIL OFL 1.1), fonts/ 폴더에 내장
- 기본 테마: 한지 클래식 (다크 모드 자동)
