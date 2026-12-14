# Step 2: prompt-builder

## 읽어야 할 파일

먼저 아래 파일들을 읽고 프로젝트의 아키텍처와 설계 의도를 파악하라:

- `/CLAUDE.md` — **문구 주입 CRITICAL 규칙이 이 step의 핵심이다**
- `/docs/PRD.md`
- `/docs/ARCHITECTURE.md`
- `/docs/ADR.md`
- `/docs/USER_FLOW.md` (§4.1 예시 프롬프트, §4.2 문구 길이 권장)
- step 1에서 생성된 `src/types/thumbnail.ts`, `src/lib/validate-brief.ts`

step 1에서 정의된 `ThumbnailBrief` 타입을 읽고 **그대로 import해서 쓰라.** 타입을 다시 정의하지 마라.

## 작업

### 1. 프롬프트 빌더 — `src/lib/build-prompt.ts`

```ts
export function buildThumbnailPrompt(
  brief: Pick<ThumbnailBrief, "prompt" | "headline">
): string
```

반드시 지킬 규칙:

- **썸네일 최적화 지시를 항상 포함한다**: 유튜브 썸네일 맥락, 고대비, 시선을 한 곳에 집중시키는 단일 주제, 문구를 넣을 여백 확보. 이 지시는 `headline` 유무와 무관하게 항상 들어간다.
- **`headline`이 있으면** 그 문구를 따옴표로 감싸 **정확한 문자열로 주입**하고, "이 문구를 번역·의역·변형·축약하지 말고 그대로 렌더링하라"는 지시를 함께 넣는다. 이유: 모델이 문구를 임의로 바꾸거나 오탈자를 내는 것을 막아야 한다 (`CLAUDE.md` CRITICAL 규칙).
- **`headline`이 없으면** 문구 관련 지시를 아예 넣지 않는다. 빈 따옴표(`""`)를 넣지 마라. 이유: 빈 따옴표는 모델에게 "빈 문자열을 그려라"로 읽힌다.
- **사용자 프롬프트 원문을 보존한다.** 요약·삭제·재작성하지 마라.
- **순수 함수여야 한다.** 네트워크·파일 I/O·`process.env` 접근 금지.

### 2. 테스트를 먼저 작성하라 — `src/lib/build-prompt.test.ts`

`scripts/hooks/tdd-guard.sh` 훅이 테스트 파일 없는 소스 작성을 차단한다. 반드시 `build-prompt.test.ts`를 먼저 만든 뒤 `build-prompt.ts`를 작성하라.

테스트 케이스:
- `headline`이 있으면 결과 문자열에 그 문구가 **글자 그대로** 포함된다
- `headline`에 따옴표나 줄바꿈이 들어 있어도 프롬프트가 깨지지 않는다
- `headline`이 없으면 문구 관련 지시와 빈 따옴표가 포함되지 않는다
- 사용자 프롬프트 원문이 결과에 그대로 포함된다
- 최적화 지시(고대비 / 여백 / 단일 주제)가 `headline` 유무와 무관하게 항상 포함된다

## Acceptance Criteria

```bash
npm run lint
npm run build
npm test
```

## 검증 절차

1. 위 AC 커맨드를 실행한다.
2. 아키텍처 체크리스트를 확인한다:
   - 순수 유틸이 `src/lib/`에 있는가? (`ARCHITECTURE.md`)
   - `CLAUDE.md`의 문구 주입 CRITICAL 규칙을 지켰는가? (문구는 별도 필드로 받아 정확한 문자열로 주입)
   - step 1의 타입을 재정의하지 않고 import했는가?
3. 결과에 따라 `phases/0-mvp/index.json`의 step 2를 업데이트한다:
   - 성공 → `"status": "completed"`, `"summary"`에 `buildThumbnailPrompt` 시그니처와 항상 포함되는 최적화 지시 항목을 한 줄로 요약
   - 수정 3회 시도 후에도 실패 → `"status": "error"` + `"error_message"`
   - 사용자 개입 필요 → `"status": "blocked"` + `"blocked_reason"` 후 즉시 중단

## 금지사항

- 사용자 프롬프트를 LLM으로 다시 쓰거나 요약하지 마라. 이유: 추가 API 호출 비용이 들고, 사용자 의도가 왜곡된다.
- `headline`을 사용자 프롬프트 문자열 안에 섞어 넣지 마라. 별도 지시문으로 분리해 주입하라. 이유: `CLAUDE.md` CRITICAL 규칙.
- 입력 검증을 여기서 하지 마라. 이유: step 1의 `validate-brief.ts`가 단독으로 담당한다 (ADR-006).
- OpenAI API 호출 코드를 작성하지 마라. 이유: step 3의 범위다.
- React 컴포넌트를 만들지 마라. 이유: step 5~7의 범위다.
- 프롬프트 빌더에 네트워크·파일 I/O를 넣지 마라. 순수 함수여야 테스트가 안정적이다.
- 기존 테스트를 깨뜨리지 마라
