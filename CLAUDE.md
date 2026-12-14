# 프로젝트: 유튜브 썸네일 생성기 (가칭)

## 기술 스택
- Next.js 15 (App Router)
- TypeScript strict mode
- Tailwind CSS
- OpenAI `gpt-image-2` (이미지 생성)

## 설계 문서 (구현 전 반드시 확인)
- `docs/PRD.md` — 무엇을 만드는가 / MVP 제외 사항
- `docs/ARCHITECTURE.md` — 디렉토리 구조, 데이터 흐름, 상태 관리
- `docs/ADR.md` — 기술 결정과 트레이드오프
- `docs/UI_GUIDE.md` — 색상·컴포넌트 클래스·금지된 안티패턴
- `docs/USER_FLOW.md` — **화면 흐름·상태 머신·에러별 복구 동선·사용자 문구의 단일 기준.** UI 구현은 이 문서와 충돌하면 틀린 구현이다.

## 아키텍처 규칙
- CRITICAL: OpenAI API 호출은 `src/app/api/` 라우트 핸들러에서만 한다. 클라이언트 컴포넌트에서 직접 호출하지 말 것. 이유: API 키가 브라우저에 노출된다.
- CRITICAL: `OPENAI_API_KEY`는 서버 환경변수로만 읽는다. `NEXT_PUBLIC_` 접두사를 붙이지 말 것.
- CRITICAL: 썸네일에 들어갈 문구(headline)는 프롬프트와 별도 필드로 받아, 모델 프롬프트에 정확한 문자열로 주입한다. 사용자 프롬프트에 문구를 섞어 넣지 말 것. 이유: 모델이 문구를 변형·오탈자 없이 렌더링하게 하려면 문구를 명시적으로 고정해야 한다.
- CRITICAL: `headline`이 있을 때 "문구 넣을 여백을 비워 둔다"는 지시를 함께 넣지 말 것. 대신 "그 자리에 이 문구를 그려 넣어라"로 명령형으로 적는다. 이유: 두 지시를 함께 주면 모델이 여백 쪽을 따라 문구를 아예 그리지 않는다 — 실측에서 문구 지정 4장 중 4장이 문구 없이 생성됐다. "비워 둔다"는 문구가 없을 때만 참이다.
- 프롬프트 조립 로직은 "문자열이 포함됐는가" 테스트만으로 검증되지 않는다. 서로 충돌하는 지시가 함께 들어가지 않는지도 테스트할 것.
- CRITICAL: 생성 라우트에 `export const maxDuration = 60`을 선언한다. 이유: 후보 4장 병렬 생성은 수십 초가 걸리는데 Vercel 기본 타임아웃은 10초다. 선언이 없으면 정상 요청이 100% 타임아웃된다.
- CRITICAL: 자동 재시도(retry)를 구현하지 말 것. 이유: 이미지 생성은 호출당 과금이므로 재시도는 사용자가 버튼을 눌러서만 일어나야 한다.
- 에러 응답 본문은 `{ code, message }`로 통일하고, UI는 `code`로 분기한다. 업스트림 원문 메시지를 사용자에게 노출하지 말 것.
- 사용자에게 보이는 에러 문구는 `src/lib/error-messages.ts` 한 곳에만 둔다. 컴포넌트·서비스·라우트에 문구를 중복 정의하지 말 것. 이유: 같은 상황에서 다른 말이 나온다.
- 입력 검증 규칙은 `src/lib/validate-brief.ts` 한 곳에 두고 클라이언트와 라우트가 함께 import한다. 양쪽에 각각 적지 말 것.
- 화면 상태(생성 중 여부·결과·선택·에러)는 `src/components/ThumbnailStudio.tsx`가 단독 소유한다. `src/app/page.tsx`는 Server Component로 두고 상태를 넣지 말 것. 이유: `page.tsx`는 tdd-guard 면제라 거기 둔 상태 머신은 테스트되지 않는다.
- 컴포넌트는 `src/components/`, 타입은 `src/types/`, 외부 API 래퍼는 `src/services/`, 순수 유틸은 `src/lib/`에 둔다.

## 개발 프로세스
- CRITICAL: 새 기능 구현 시 반드시 테스트를 먼저 작성하고, 테스트가 통과하는 구현을 작성할 것 (TDD). `scripts/hooks/tdd-guard.sh` 훅이 테스트 없는 소스 파일 작성을 차단한다.
- tdd-guard 면제 대상: `src/types/`, `page.tsx`·`layout.tsx`·`error.tsx`·`loading.tsx`, `*.config.*`, `*.json`, `*.css`, `*.md`. 그 외 `src/`의 `.ts`/`.tsx`는 동명의 `.test.ts(x)`가 먼저 존재해야 쓸 수 있다.
- Python 스크립트에서 파일·프로세스 입출력을 할 때는 `encoding="utf-8"`을 명시할 것. 이유: Windows 기본 인코딩이 cp949라 한글 문서·출력이 깨진다.
- 커밋 메시지는 conventional commits 형식을 따를 것 (feat:, fix:, docs:, refactor:)

## 명령어
npm run dev      # 개발 서버
npm run build    # 프로덕션 빌드
npm run lint     # ESLint
npm run test     # 테스트
