# Step 7: flow-integration

## 읽어야 할 파일

먼저 아래 파일들을 읽고 프로젝트의 아키텍처와 설계 의도를 파악하라:

- `/CLAUDE.md`
- `/docs/PRD.md`
- `/docs/ARCHITECTURE.md` (패턴 / 데이터 흐름 / 상태 관리)
- `/docs/ADR.md` (특히 ADR-005 취소, ADR-007 누적)
- `/docs/UI_GUIDE.md`
- `/docs/USER_FLOW.md` — **이 step은 이 문서 전체를 구현하는 step이다. §3 상태 머신과 §5 에러 표가 명세다**
- step 1에서 생성된 `src/types/thumbnail.ts`
- step 4에서 생성된 `src/app/api/thumbnails/route.ts` (받는 필드 이름과 에러 응답 규격)
- step 5에서 생성된 `src/components/ThumbnailForm.tsx` (props 시그니처)
- step 6에서 생성된 `src/components/ThumbnailResults.tsx` (props 시그니처)
- step 0에서 생성된 `src/app/page.tsx`

**폼과 결과 컴포넌트의 실제 props 이름을 읽고 그대로 연결하라.** 컴포넌트를 수정해야 할 것 같으면, 먼저 그 컴포넌트가 이미 제공하는 콜백으로 해결되는지 확인하라.

## 작업

### 1. 오케스트레이터 — `src/components/ThumbnailStudio.tsx`

Client Component다. 파일 맨 위에 `"use client"`를 넣는다. props는 받지 않는다.

이 컴포넌트가 **단독으로 소유하는 상태**:

| 상태 | 타입 | 설명 |
|------|------|------|
| `state` | `GenerationState` | `"idle"` / `"generating"` / `"error"` |
| `batches` | `ThumbnailBatch[]` | 최신 묶음이 맨 앞 (ADR-007) |
| `selectedId` | `string \| null` | 전체 묶음 통틀어 1개 |
| `errorCode` | `ThumbnailErrorCode \| null` | 현재 에러 |
| `notice` | `string \| null` | 취소 안내 같은 비(非)에러 메시지 |
| `elapsedSeconds` | `number` | 생성 중 1초마다 증가 |
| `pendingCount` | `number` | 진행 중인 요청의 후보 수 (스켈레톤 수) |
| `lastRequest` | 직전 요청 정보 | `다시 시도`에 재사용 |

`AbortController`는 `useRef`로 보관한다.

### 2. 생성 플로우

1. `ThumbnailForm`의 `onSubmit(brief, referenceImage)`를 받는다.
2. `errorCode`·`notice`를 비운다 (에러 배너는 다음 생성을 시작할 때 사라진다).
3. `state = "generating"`, `pendingCount = brief.count`, `elapsedSeconds = 0`으로 두고 1초 타이머를 건다.
4. `FormData`를 만들어 `POST /api/thumbnails`에 보낸다. **`AbortController.signal`을 `fetch`에 전달한다.**
5. 응답 처리:
   - `ok` → 새 `ThumbnailBatch`를 만들어 **`batches` 맨 앞에 추가**한다. `state = "idle"`. 이전 묶음은 지우지 않는다.
   - `!ok` → 본문 `{ code, message }`를 읽어 `errorCode = code`, `state = "error"`. **`batches`는 건드리지 않는다** (실패 한 번에 이전 성과를 치우지 않는다).
   - **`!ok`인데 본문을 `{ code }`로 파싱할 수 없는 경우** → 상태 코드로 유추한다: `504`면 `"TIMEOUT"`, 그 외는 `"UPSTREAM_FAILED"`. 이유: `maxDuration`(60초)을 넘기면 플랫폼이 함수를 죽이므로 라우트가 JSON 본문을 만들지 못한 채 504가 온다 (ADR-005). 이 경로가 없으면 타임아웃이 아무 메시지 없는 침묵으로 끝난다.
   - `fetch`가 reject (오프라인 등) → `errorCode = "NETWORK"`.
   - `AbortError` → 에러가 아니다. `state = "idle"`, `notice = "생성을 취소했습니다. 이미 시작된 요청의 비용은 발생했을 수 있습니다."`
6. 어느 경로든 타이머를 해제하고 `pendingCount = 0`으로 되돌린다.

**취소**: `ThumbnailResults`의 스켈레톤 영역 옆에 "취소" 버튼을 둔다. 누르면 `abort()`한다. **폼 입력값은 하나도 건드리지 않는다** — 폼이 자체적으로 들고 있으므로 그대로 남는다.

**부분 실패**: `failedCount`를 묶음에 담아 `ThumbnailResults`에 넘기기만 한다. 부족분을 채우는 별도 동작은 만들지 않는다 (ADR-007) — 사용자가 다시 생성하면 새 묶음이 쌓이고 이번 묶음은 그대로 남는다.

### 3. 에러 코드 → 복구 버튼 매핑 (이 step의 핵심)

**문구는 직접 적지 마라.** `src/lib/error-messages.ts`의 `ERROR_MESSAGES[errorCode]`를 쓴다 (ADR-006). 이 컴포넌트가 결정하는 것은 **문구가 아니라 "복구 버튼을 줄 것인가"** 다.

| code | 복구 버튼 |
|------|-----------|
| `EMPTY_PROMPT` / `INVALID_COUNT` / `UNSUPPORTED_IMAGE_TYPE` / `IMAGE_TOO_LARGE` | 없음 (폼이 제출 전에 막으므로 거의 도달하지 않는다) |
| `PROMPT_REJECTED` | **없음** |
| `MISSING_API_KEY` | **없음** |
| `RATE_LIMITED` / `UPSTREAM_FAILED` / `TIMEOUT` / `NETWORK` | `다시 시도` |

`다시 시도`는 `lastRequest`에 보관해 둔 직전 입력으로 같은 요청을 한 번 더 보낸다. 자동으로 보내지 않는다 — 사용자가 눌러야 한다.

**`PROMPT_REJECTED`와 `MISSING_API_KEY`에 "다시 시도" 버튼을 만들지 마라.**

- `PROMPT_REJECTED`: 같은 프롬프트로 재시도하면 같은 실패를 반복하면서 과금만 된다. 사용자가 프롬프트를 고쳐야 한다.
- `MISSING_API_KEY`: 사용자가 화면에서 고칠 수 있는 것이 아니다. 서버 설정을 바꿔야 한다.

에러 배너는 **폼 바로 아래 1개**. `role="alert"`. 토스트·모달·`alert()` 금지. 시간이 지나 자동으로 사라지지 않는다.

### 4. 페이지 연결 — `src/app/page.tsx`

`page.tsx`는 **Server Component로 유지한다.** `"use client"`를 넣지 말고, 상태도 두지 말고, `ThumbnailStudio`를 렌더하기만 한다. 페이지 제목과 레이아웃(`max-w-5xl`, 좌측 정렬)은 `UI_GUIDE.md`를 따른다.

### 5. 테스트를 먼저 작성하라 — `src/components/ThumbnailStudio.test.tsx`

`tdd-guard` 훅이 테스트 없는 소스 작성을 차단한다. 테스트 파일을 먼저 만들어라. (`page.tsx`는 훅 예외라 테스트가 필요 없다.)

`fetch`를 mock한다. 타이머는 `vi.useFakeTimers()`를 쓴다. 테스트 케이스:

- 제출하면 `state`가 `generating`이 되어 스켈레톤이 뜨고 폼이 비활성화된다
- 성공 응답이 오면 새 묶음이 **목록 맨 앞**에 추가된다
- 두 번 연속 생성하면 묶음이 2개가 되고 **이전 묶음이 아래에 남아 있다**
- 취소를 누르면 `abort`가 호출되고 `idle`로 돌아가며 취소 안내가 뜬다 (에러 배너가 아니다)
- 에러 응답이 와도 **이미 쌓인 묶음이 그대로 남아 있다**
- `code: "UPSTREAM_FAILED"` → 해당 문구와 "다시 시도" 버튼이 **있다**
- `code: "PROMPT_REJECTED"` → 해당 문구가 뜨고 "다시 시도" 버튼이 **없다**
- `code: "MISSING_API_KEY"` → 해당 문구가 뜨고 "다시 시도" 버튼이 **없다**
- `fetch`가 reject → `NETWORK` 문구가 뜬다
- 본문 없는 `504` 응답 → `TIMEOUT` 문구가 뜬다 (침묵하지 않는다)
- 본문 없는 `500` 응답 → `UPSTREAM_FAILED` 문구가 뜬다
- 다음 생성을 시작하면 이전 에러 배너가 사라진다
- 생성 중 1초가 지나면 경과 시간 표시가 갱신된다

## Acceptance Criteria

```bash
npm run lint
npm run build
npm test
```

## 검증 절차

1. 위 AC 커맨드를 실행한다.
2. 아키텍처 체크리스트를 확인한다:
   - `page.tsx`가 Server Component로 남아 있는가? (`"use client"` 없음, 상태 없음)
   - 상태 머신이 `ThumbnailStudio` 한 곳에만 있는가?
   - 문구를 하드코딩하지 않고 `ERROR_MESSAGES`에서 가져오는가? (ADR-006)
   - `PROMPT_REJECTED`·`MISSING_API_KEY`에 재시도 버튼이 없는가?
   - 클라이언트에서 OpenAI를 직접 호출하지 않고 `/api/thumbnails`만 부르는가? (`CLAUDE.md` CRITICAL)
   - `UI_GUIDE.md`의 안티패턴을 피했는가?
3. 결과에 따라 `phases/0-mvp/index.json`의 step 7을 업데이트한다:
   - 성공 → `"status": "completed"`, `"summary"`에 `ThumbnailStudio`가 소유한 상태 목록과 `page.tsx` 연결 방식을 한 줄로 요약
   - 수정 3회 시도 후에도 실패 → `"status": "error"` + `"error_message"`
   - 사용자 개입 필요 → `"status": "blocked"` + `"blocked_reason"` 후 즉시 중단

## 금지사항

- **자동 재시도를 넣지 마라.** 타이머로 재요청하는 코드를 쓰지 마라. 이유: 호출당 과금이며, 재시도는 항상 사용자가 눌러서 일어나야 한다 (`USER_FLOW.md` §5).
- `PROMPT_REJECTED`·`MISSING_API_KEY`에 "다시 시도" 버튼을 만들지 마라. 이유: 전자는 같은 실패를 반복하며 과금되고, 후자는 사용자가 화면에서 고칠 수 없다.
- 에러 발생 시 `batches`를 비우지 마라. 이유: 실패 한 번에 이전 성과를 치우면 안 된다.
- 에러 문구를 이 컴포넌트에 직접 적지 마라. `ERROR_MESSAGES`를 쓰라. 이유: step 5의 폼도 같은 코드의 문구를 보여주므로, 두 곳에 적으면 같은 상황에서 다른 말이 나온다 (ADR-006).
- 부족분 채우기·부분 실패 전용 재요청을 만들지 마라. 이유: 결과 누적이 같은 목적을 이미 달성한다 (ADR-007).
- 업스트림/서버의 `message` 값을 사용자에게 그대로 보여주지 마라. `code`로 분기해 위 표의 문구를 쓰라. 이유: 영어 + 내부 용어라 사용자가 할 수 있는 일이 없다.
- `page.tsx`에 `"use client"`나 `useState`를 넣지 마라. 이유: Server Component 기본 원칙(`ARCHITECTURE.md`)이며, 상태 머신은 테스트 가능한 컴포넌트에 있어야 한다.
- `localStorage`·`sessionStorage`·서버 저장을 쓰지 마라. 이유: ADR-004·ADR-007 — 누적은 메모리 내 세션 한정이다.
- 토스트·모달·`window.alert`로 에러를 표시하지 마라. 이유: 수초 뒤 사라지는 알림은 수십 초 기다린 뒤의 실패를 설명하기에 부족하다.
- 진행률 바를 만들지 마라. 이유: 업스트림이 진행률을 주지 않아 가짜가 된다.
- 폼이나 결과 컴포넌트의 책임을 이 파일로 옮겨 재구현하지 마라. 이유: step 5·6에서 이미 테스트된 코드가 갈라진다.
- 기존 테스트를 깨뜨리지 마라
