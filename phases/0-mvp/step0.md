# Step 0: project-setup

## 읽어야 할 파일

먼저 아래 파일들을 읽고 프로젝트의 아키텍처와 설계 의도를 파악하라:

- `/CLAUDE.md`
- `/docs/ARCHITECTURE.md`
- `/docs/ADR.md`
- `/docs/USER_FLOW.md`

리포지토리 루트의 현재 상태도 확인하라 (`ls -a`). 이미 `CLAUDE.md`, `docs/`, `scripts/`, `.claude/`, `.gitignore`, `phases/`가 존재한다.

## 작업

Next.js 15 (App Router) + TypeScript strict + Tailwind CSS 프로젝트를 **리포지토리 루트에** 초기화한다. 소스 코드는 `src/` 아래에 둔다.

1. **기존 파일 보존이 최우선이다.** `create-next-app`은 기존 파일과 충돌하거나 디렉토리를 비우려 할 수 있다. 충돌이 발생하면 `create-next-app`을 쓰지 말고 `package.json`, `tsconfig.json`, `next.config.ts`, `postcss.config.mjs`, Tailwind 설정, `src/app/layout.tsx`, `src/app/globals.css`를 직접 작성하라.

2. `package.json` scripts를 아래와 같이 설정한다:
   ```
   "dev": "next dev",
   "build": "next build",
   "lint": "next lint",
   "test": "vitest run --passWithNoTests"
   ```
   `--passWithNoTests`는 필수다. 이유: 이 step에는 테스트 파일이 없고, `Stop` 훅이 매 세션 종료 시 `npm run test`를 실행하므로 테스트 파일이 없을 때 실패하면 안 된다.

3. 테스트 환경을 구성한다: `vitest`, `@vitejs/plugin-react`, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom`. `vitest.config.ts`에서 `environment: "jsdom"`, `globals: true`로 설정하고 `@/*` → `src/*` alias를 `tsconfig.json`과 vitest 양쪽에 모두 설정한다.

4. `.env.example` 파일을 만들어 `OPENAI_API_KEY=` 한 줄을 넣는다. `.gitignore`에 `.env.local`을 **추가(append)** 한다. 기존 `.gitignore` 내용을 지우지 마라.

5. `src/app/layout.tsx`와 `src/app/page.tsx`를 최소 스켈레톤으로 만든다. `page.tsx`는 페이지 제목 텍스트 하나만 렌더링한다. 배경·텍스트 색상은 `/docs/UI_GUIDE.md`를 따른다.

## Acceptance Criteria

```bash
npm run lint
npm run build
npm test
```

세 커맨드가 모두 에러 없이 통과해야 한다.

## 검증 절차

1. 위 AC 커맨드를 실행한다.
2. 아키텍처 체크리스트를 확인한다:
   - `ARCHITECTURE.md`의 `src/` 디렉토리 구조를 따르는가?
   - `ADR.md` 기술 스택(Next.js 15, TypeScript strict, Tailwind)을 벗어나지 않았는가?
   - `CLAUDE.md` CRITICAL 규칙을 위반하지 않았는가?
3. 결과에 따라 `phases/0-mvp/index.json`의 step 0을 업데이트한다:
   - 성공 → `"status": "completed"`, `"summary"`에 생성한 설정 파일 경로와 테스트 러너 구성을 한 줄로 요약
   - 수정 3회 시도 후에도 실패 → `"status": "error"`, `"error_message"`에 구체적 에러 내용
   - 사용자 개입 필요 → `"status": "blocked"`, `"blocked_reason"` 기록 후 즉시 중단

## 금지사항

- `CLAUDE.md`, `docs/`, `scripts/`, `.claude/`, `phases/` 안의 기존 파일을 수정·삭제하지 마라. 이유: harness 가드레일과 훅 설정이며, 삭제하면 이후 모든 step이 전제를 잃는다.
- 썸네일 생성 로직·OpenAI 호출 코드·UI 컴포넌트를 만들지 마라. 이유: 이 step은 환경 구성만 담당한다.
- `OPENAI_API_KEY`의 실제 값을 파일에 적지 마라. 이유: 키 유출.
- 기존 테스트를 깨뜨리지 마라
