# Jay's Trip · MOBILE-DESIGN.md

Design source of truth. Read before any UI change; refresh (don't regenerate) when it changes.

## App Read
APP READ: SNS-to-itinerary travel planner for 20-30s travellers (foreign visitors to Korea + Korean weekend trippers), calm editorial "travel notebook" language where real place photos carry the UI, leaning plain HTML/CSS PWA with native-feeling chrome.
platforms: mobile web / installed PWA first-class (iOS Safari, Android Chrome) · desktop best-effort (480px column)
posture: unified-brand
offline: local-first (all data on device), offline state N/A
stack: single-file HTML + vanilla JS (React Native skill rules adapted; no RN port)

## Dials
- DESIGN_EXPRESSION: 6 — branded content + cute/pretty type voice (user brief 2026-11-28), quiet native-like chrome
- MOTION_INTENSITY: 3 — press scale, sheet slide only; all off under prefers-reduced-motion
- VISUAL_DENSITY: 4 — travel planning is browse-then-act; list rows, not dashboards

Signature element per screen (one bold move each):
- Discover: SNS sample rail with full-bleed photos
- Trip: itinerary timeline with large hanging times
- Today: "next stop" photo block with the two actions you need on the street
- Memories: photo mosaic of visited places
- Welcome: two photo mode cards

## Nav Read (unchanged by redesign)
tabs (5): 발견 · 바구니 · 내 여행 · 오늘(귀국 후: 기록) · 알림
- 발견 → sheet: place detail → sheet: map / booking wizard
- 바구니 → sheet: clip detail, import, AI candidates
- 내 여행 → push: 예약·준비 센터 (segments: 둘러보기 / 준비 목록 / 내 예약) with header back
- 오늘 → sheet: scenario alternatives
- 알림 → sheet: scenario alternatives
- top bar: trip switcher (mode, region, stage) as one sheet; language toggle
sheets: import, analysis, clip, detail, map, book, scenario, how-route, controls(trip), credits, region, wizard, setup, record, confirm
back: sheet close X on every sheet; booking center header back returns to 내 여행

## Tokens (values below = 'note' base layer; the shipped default theme is hanji, see Themes)
Color (one gray family, one accent):
- bg #F7F7F5 / dark #111312
- surface #FFFFFF / dark #1A1D1C
- ink #151917 / dark #ECEEEC
- ink-2 #4A524E / dark #B4BBB7
- ink-3 #7C8580 / dark #858D89
- line #E4E6E3 / dark #2A2F2D
- fill #EFF0EE / dark #232826
- accent #D94F30 (vermilion, Korean signage / stamp red) / dark #F06A4B — the ONLY accent
- positive #2F7D5B, caution #A86A12 (state only, never decoration)
- one gradient allowed: photo scrim (transparent → 60% black) for text on photos

Type: NanumSquareRound (SIL OFL), self-hosted R 400 / B 700 / EB 800 (covers KS 2,350 Hangul; rare syllables fall back to system font)
- display 28/1.3 800 · title 19/1.35 800 · body-strong 15 700 · label 13.5 700 · body 15/1.65 400 · caption 13 400 · micro 11.5 700
- font-synthesis:none; no uppercase English eyebrows (Jua was dropped 2026-11-29: clogged at 12-13.5px)

Shape: radius 8 (thumbnails, inputs, chips small), 12 (buttons, media tiles), 20 (sheets top). Nothing else.
Elevation: e1 = hairline border only; e2 = sheet shadow. No card shadows.
Spacing: 4/8 scale; screen padding 20; section gap 32; row min-height 56; touch targets >= 44.
Icons: Lucide (ISC) only, 20px, stroke 1.75, currentColor. No emoji anywhere in UI.
Motion: press scale .97 spring-ish 120ms; sheet slide 220ms; prefers-reduced-motion → none.

## Copy rules
Korean first, plain and specific. No em-dashes, no emoji, no exclamation onboarding voice, no English eyebrows. One honesty note per screen max (footer), but keep full disclaimers inside booking/payment-adjacent sheets.

## Themes (user-selectable, 🧭 › 디자인 테마; stored in G.theme)
Same layout and type; each theme swaps color tokens + radius scale + button/chip/segment shape + group surface (border vs soft shadow).
- hanji (DEFAULT, chosen by user 2026-11-29): paper #F3EEE3 + pine #2E5B4E, radii 4/6/14, crisp; auto dark variant (#1A1814 / sage #7FB8A4)
- note: neutral paper + vermilion, radii 8/12/20, follows system dark
- sea: teal #0F8FA6, radii 12/18/26, pill buttons, shadowed groups
- blossom: pink #E8557F on blush, radii 14/22/30, pills, pink-tinted shadow
- mono: white/black + yellow #FFD21F fills (yellow never used as text), radii 10/14/22, yellow tab pill
- night: always dark, periwinkle #8EA8FF
Rule: --accent = fills, --accent-fg = text/icons (keeps contrast when the accent is light)
