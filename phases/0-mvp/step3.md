# Step 3: openai-service

## 읽어야 할 파일

먼저 아래 파일들을 읽고 프로젝트의 아키텍처와 설계 의도를 파악하라:

- `/CLAUDE.md`
- `/docs/ARCHITECTURE.md`
- `/docs/ADR.md` (특히 ADR-001, ADR-002, ADR-003, ADR-005)
- `/docs/USER_FLOW.md` — **§5 에러 분류표. 업스트림 실패를 어떤 코드로 분류할지가 여기서 정해진다**
- step 1에서 생성된 `src/types/thumbnail.ts`
- step 2에서 생성된 `src/lib/build-prompt.ts`

이전 step에서 만들어진 타입을 꼼꼼히 읽고, 타입을 재정의하지 말고 그대로 import해서 쓰라.

## 작업

### 1. OpenAI 이미지 생성 래퍼 — `src/services/openai-image.ts`

```ts
export class ThumbnailServiceError extends Error {
  constructor(public code: ThumbnailErrorCode, message: string);
}

export async function generateThumbnails(params: {
  prompt: string;              // step 2의 buildThumbnailPrompt 결과물 (완성된 프롬프트)
  referenceImage?: Blob;       // 선택 입력
  count: number;               // 생성할 후보 수 (2~4)
  signal?: AbortSignal;        // 클라이언트 취소 전파용 (ADR-005)
}): Promise<ThumbnailGenerationResult>
```

반드시 지킬 규칙:

- **모델 ID를 파일 상단 단일 상수로 둔다.** 구현 전 https://developers.openai.com/api/docs/guides/image-prompting 를 확인해 정확한 모델 ID, 엔드포인트 경로, 파라미터 이름을 확정하라. 문서 확인이 불가능하면 상수를 `"gpt-image-2"`로 두고, **그 사실을 step summary에 반드시 기록하라.** 추측한 값을 확정된 것처럼 적지 마라.
- **출력 사이즈는 `1280x720` 고정** (ADR-002). 하드코딩된 상수로 둔다.
- **`referenceImage`가 있으면 이미지 편집 엔드포인트, 없으면 이미지 생성 엔드포인트**를 사용한다.
- **`count`개 요청을 `Promise.allSettled`로 병렬 실행한다** (ADR-003). `n` 파라미터로 여러 장을 요청하지 마라. 이유: `gpt-image-2`의 `n` 지원 범위가 문서상 불명확하다.
- **`signal`을 모든 업스트림 요청에 전달한다** (ADR-005). 이유: 사용자가 취소했는데 서버가 계속 호출하면 비용만 발생한다.
- **부분 실패를 허용한다.** 성공한 것만 `thumbnails`에 담고 실패 수를 `failedCount`에 담는다.
- **API 키는 `process.env.OPENAI_API_KEY`에서만 읽는다.** 키가 없으면 `ThumbnailServiceError("MISSING_API_KEY", ...)`를 throw한다.
- 응답의 base64 이미지를 `data:image/png;base64,...` 형태 data URL로 변환해 `GeneratedThumbnail.dataUrl`에 담는다. `id`는 고유값이면 된다 (`crypto.randomUUID()` 등).

### 2. 업스트림 실패 분류 — 이 step의 핵심

**전부 실패했을 때, 실패 원인을 `ThumbnailErrorCode`로 분류해 `ThumbnailServiceError`를 throw한다.** 분류 기준:

| 업스트림 상황 | 던질 code |
|---|---|
| 콘텐츠 정책 위반으로 거절 (400 + 정책 관련 에러 타입/메시지) | `PROMPT_REJECTED` |
| 429 또는 rate limit 응답 | `RATE_LIMITED` |
| `OPENAI_API_KEY` 미설정 | `MISSING_API_KEY` |
| 그 외 모든 실패 (5xx, 파싱 실패, 알 수 없는 오류) | `UPSTREAM_FAILED` |

**왜 분류하는가**: `PROMPT_REJECTED`는 사용자가 프롬프트를 고쳐야 하고, `RATE_LIMITED`는 그냥 기다렸다 다시 누르면 된다. 전부 `UPSTREAM_FAILED`로 뭉개면 사용자가 "다시 시도"를 눌러 **같은 실패에 반복 과금**한다 (`USER_FLOW.md` §5).

분류 규칙:
- 실패가 여러 개면 **`PROMPT_REJECTED`를 최우선**으로 채택한다. 이유: 프롬프트 자체가 문제라면 재시도는 전부 같은 결과다.
- 그다음 우선순위는 `RATE_LIMITED`, 마지막이 `UPSTREAM_FAILED`.
- `signal`로 중단된 경우(`AbortError`)는 **throw하되 `ThumbnailServiceError`로 감싸지 않는다.** 이유: 취소는 에러가 아니며, 라우트와 UI가 별도로 처리한다.

### 3. 테스트를 먼저 작성하라 — `src/services/openai-image.test.ts`

`tdd-guard` 훅이 테스트 없는 소스 작성을 차단한다. 테스트 파일을 먼저 만들어라.

HTTP 레이어(`fetch` 또는 OpenAI SDK)를 mock한다. 테스트 케이스:
- `count`개만큼 병렬 호출이 발생한다
- 일부 요청이 실패하면 성공분만 반환하고 `failedCount`가 실패 수와 일치한다
- 요청에 사이즈 `1280x720`이 전달된다
- `referenceImage` 유무에 따라 호출되는 엔드포인트가 달라진다
- `signal`이 업스트림 호출에 전달된다
- `OPENAI_API_KEY`가 없으면 `code === "MISSING_API_KEY"`로 throw한다
- 전부 실패 + 콘텐츠 정책 거절 → `code === "PROMPT_REJECTED"`
- 전부 실패 + 429 → `code === "RATE_LIMITED"`
- 전부 실패 + 500 → `code === "UPSTREAM_FAILED"`
- 정책 거절과 500이 섞여 전부 실패 → `code === "PROMPT_REJECTED"` (우선순위 검증)

## Acceptance Criteria

```bash
npm run lint
npm run build
npm test
```

## 검증 절차

1. 위 AC 커맨드를 실행한다.
2. 아키텍처 체크리스트를 확인한다:
   - 외부 API 래퍼가 `src/services/`에 있는가?
   - ADR-002(1280x720), ADR-003(병렬 요청), ADR-005(signal 전달) 결정을 지켰는가?
   - API 키를 서버 환경변수로만 읽는가? (`CLAUDE.md` CRITICAL)
   - 던지는 code가 `USER_FLOW.md` §5 표에 있는 값인가?
3. 결과에 따라 `phases/0-mvp/index.json`의 step 3을 업데이트한다:
   - 성공 → `"status": "completed"`, `"summary"`에 `generateThumbnails` 시그니처, **확정한 모델 ID / 엔드포인트**, `ThumbnailServiceError`가 던지는 code 목록을 한 줄로 요약
   - 수정 3회 시도 후에도 실패 → `"status": "error"` + `"error_message"`
   - 사용자 개입 필요 → `"status": "blocked"` + `"blocked_reason"` 후 즉시 중단

## 금지사항

- 테스트에서 실제 네트워크 호출을 하지 마라. 이유: 호출당 비용이 발생하고 테스트가 불안정해진다.
- **재시도(retry) 로직을 추가하지 마라.** 이유: 호출당 과금이므로 재시도는 사용자가 눌러서만 일어나야 한다 (`USER_FLOW.md` §5). `execute.py`가 step 단위 재시도를 이미 담당한다.
- 큐·캐시·스로틀을 추가하지 마라. 이유: MVP 범위 밖이다.
- 사용자에게 보여줄 한국어 문구를 이 파일에 두지 마라. 이유: 문구는 UI 레이어(step 7) 소유다. 여기서는 code와 디버깅용 message만 만든다.
- 업스트림 원문 에러 메시지를 사용자 노출용으로 가공하지 마라. 이유: UI가 code로 분기해 자체 문구를 쓴다.
- React 컴포넌트나 API 라우트를 만들지 마라. 이유: step 4~7의 범위다.
- 생성 결과를 디스크나 DB에 저장하지 마라. 이유: ADR-004 상태 비저장 결정.
- 기존 테스트를 깨뜨리지 마라
