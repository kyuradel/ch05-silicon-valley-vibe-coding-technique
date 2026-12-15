# 유튜브 썸네일 생성기

자연어 브리프 한 줄과 문구만 주면 AI가 유튜브 썸네일 후보를 만들어 준다. 전담 디자이너 없이 혼자 썸네일을 만들어야 하는 개인 크리에이터를 위한 도구다.

![thumbnail sample](docs/assets/sample.png)

```
프롬프트: 짙은 남색 배경에 굵은 흰색 도형 하나. 장식 없이 단순하게.
문구:     한 달 만에 10만
→ 1280x720 PNG 2~4장
```

## 왜 문구를 따로 받는가

이 제품의 핵심 설계다. 문구를 프롬프트에 섞어 쓰면 모델이 문구를 의역하거나 오탈자를 낸다. 그래서 문구는 **별도 필드**로 받아 모델 프롬프트에 정확한 문자열로 고정 주입한다.

실제로 개발 중 이것 때문에 결함이 하나 나왔다. 프롬프트에 "문구 넣을 여백을 비워 둔다"와 "문구를 렌더링한다"가 함께 들어가자 모델이 여백 쪽을 따라 **문구를 아예 그리지 않았다** (문구 지정 4장 중 4장). 지금은 `headline` 유무로 여백 지시를 분기한다 — 자세한 내용은 [`docs/ADR.md`](docs/ADR.md)와 [`src/lib/build-prompt.ts`](src/lib/build-prompt.ts).

## 시작하기

```bash
npm install

# OPENAI_API_KEY를 설정한다 (.env.local은 .gitignore에 있다)
cp .env.example .env.local
# .env.local 을 열어 키를 넣는다

npm run dev        # http://localhost:3000
```

키 없이도 앱은 뜬다. 생성을 시도하면 "서버에 OpenAI API 키가 설정되지 않았습니다" 안내가 나온다.

> `OPENAI_API_KEY`에 `NEXT_PUBLIC_` 접두사를 붙이지 말 것. 붙이면 키가 브라우저 번들에 들어간다.

## 기능

| 기능 | 설명 |
|---|---|
| 프롬프트 입력 | 배경·분위기·구도를 자연어로. 예시 칩 3개로 바로 시작 가능 |
| 문구 분리 주입 | 썸네일에 들어갈 문구를 별도 필드로 받아 정확히 렌더링 |
| 참고 이미지 | 얼굴·제품 사진을 소재로 반영 (PNG/JPG/WEBP, 25MB 이하) |
| 16:9 프리셋 | 1280x720 고정 — 유튜브 권장 사이즈, 후처리 불필요 |
| 후보 2~4장 | 병렬 생성해 비교 선택 |
| 생성 취소 | 수십 초 걸리는 생성을 언제든 중단 |
| 후보 누적 | 다시 생성해도 이전 후보가 남아 비교 가능 (세션 한정) |
| 다운로드 | 선택한 후보를 PNG로 |

로그인·DB·생성 이력 보관·썸네일 편집은 범위 밖이다. 새로고침하면 결과는 사라진다.

## 구조

```
src/
├── app/
│   ├── page.tsx                   Server Component. Studio를 렌더만
│   └── api/thumbnails/route.ts    POST — 검증 → 프롬프트 조립 → 생성 (maxDuration=60)
├── components/
│   ├── ThumbnailStudio.tsx        화면 상태 머신 단독 소유
│   ├── ThumbnailForm.tsx          입력 + 즉시 피드백 (fetch 안 함)
│   └── ThumbnailResults.tsx       결과 묶음 + 선택 + 다운로드
├── lib/
│   ├── build-prompt.ts            프롬프트 조립 (순수)
│   ├── validate-brief.ts          입력 검증 — 클라이언트·서버 공유
│   └── error-messages.ts          에러 코드 → 사용자 문구 (유일한 출처)
├── services/openai-image.ts       OpenAI 호출 래퍼 + 실패 분류
└── types/thumbnail.ts             도메인 타입 · 에러 코드 · 상태 타입
```

**OpenAI 호출은 API 라우트에서만** 한다. 클라이언트에서 직접 부르면 키가 노출된다.

에러는 전부 `{ code, message }`로 통일하고 UI가 `code`로 분기한다. 코드마다 복구 동선이 다르다 — 예를 들어 `PROMPT_REJECTED`(콘텐츠 정책 거절)와 `MISSING_API_KEY`에는 **"다시 시도" 버튼을 주지 않는다.** 재시도해도 같은 실패를 반복하며 과금만 되기 때문이다. 전체 매핑은 [`docs/USER_FLOW.md`](docs/USER_FLOW.md) §5.

## 문서

| 문서 | 내용 |
|---|---|
| [`docs/PRD.md`](docs/PRD.md) | 무엇을 만드는가 / MVP 제외 사항 |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | 디렉토리 구조, 데이터 흐름, 상태 관리 |
| [`docs/ADR.md`](docs/ADR.md) | 기술 결정 7건과 트레이드오프 |
| [`docs/UI_GUIDE.md`](docs/UI_GUIDE.md) | 색상·컴포넌트 클래스·금지된 안티패턴 |
| [`docs/USER_FLOW.md`](docs/USER_FLOW.md) | 화면 흐름·상태 머신·에러별 복구 동선·확정 문구 |

UI 구현이 `USER_FLOW.md`와 충돌하면 틀린 구현이다.

## 개발

```bash
npm run dev      # 개발 서버
npm run lint     # ESLint
npm run test     # vitest (98개)
npm run build    # 프로덕션 빌드
```

TDD가 강제된다. `scripts/hooks/tdd-guard.sh` 훅이 테스트 파일 없는 소스 작성을 차단한다. 면제 대상은 `src/types/`, `page.tsx`·`layout.tsx`, 설정 파일, 마크다운이다.

> **`npm run build`는 dev 서버를 끄고 실행할 것.** `next build`와 `next dev`가 같은 `.next` 디렉토리를 쓰기 때문에, 켜둔 채로 빌드하면 dev 서버가 `Cannot find module './887.js'`로 500을 낸다.

## 이 리포지토리에 대하여

[Harness 프레임워크](scripts/execute.py)로 구현했다. 기획 문서를 가드레일로 두고, 작업을 자기완결적인 step으로 쪼갠 뒤, 각 step을 독립된 Claude 세션이 TDD로 구현한다.

```bash
python scripts/execute.py 0-mvp
```

`phases/0-mvp/`에 8개 step이 정의돼 있다. execute.py가 브랜치 생성, 가드레일 주입(`CLAUDE.md` + `docs/*.md`), step 간 컨텍스트 누적, 실패 시 자가 교정(최대 3회), 2단계 커밋을 처리한다.

| step | 범위 |
|---|---|
| 0 `project-setup` | Next.js 15 + TS strict + Tailwind + vitest |
| 1 `core-contract` | 타입 · 공유 검증 · 에러 문구 |
| 2 `prompt-builder` | 프롬프트 조립 |
| 3 `openai-service` | OpenAI 호출 + 실패 분류 |
| 4 `api-route` | 생성 엔드포인트 |
| 5 `ui-form` | 입력 폼 |
| 6 `ui-results` | 결과 그리드 |
| 7 `flow-integration` | 상태 머신 조립 |

## 기술 스택

Next.js 15 (App Router) · React 19 · TypeScript strict · Tailwind CSS v4 · vitest + Testing Library · OpenAI 이미지 생성 API

모델 ID는 [`src/services/openai-image.ts`](src/services/openai-image.ts) 상단 상수 한 줄이다. 교체할 일이 생기면 그 줄만 고치면 된다.
