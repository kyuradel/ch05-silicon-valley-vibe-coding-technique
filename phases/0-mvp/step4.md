# Step 4: api-route

## 읽어야 할 파일

먼저 아래 파일들을 읽고 프로젝트의 아키텍처와 설계 의도를 파악하라:

- `/CLAUDE.md`
- `/docs/PRD.md` (입력/출력 표)
- `/docs/ARCHITECTURE.md` (데이터 흐름)
- `/docs/ADR.md` (특히 ADR-005, ADR-006)
- `/docs/USER_FLOW.md` — **§5 에러 분류표의 code ↔ HTTP 매핑이 이 step의 명세다**
- step 1에서 생성된 `src/types/thumbnail.ts`, `src/lib/validate-brief.ts`
- step 2에서 생성된 `src/lib/build-prompt.ts`
- step 3에서 생성된 `src/services/openai-image.ts`

이전 step에서 만들어진 `validateBrief` 계열 함수, `buildThumbnailPrompt`, `generateThumbnails`, `ThumbnailServiceError`의 **실제 시그니처를 읽고 그에 맞춰 호출하라.** 로직을 다시 구현하지 마라.

## 작업

### 1. 생성 API 라우트 — `src/app/api/thumbnails/route.ts`

파일 상단에 반드시 선언한다:

```ts
export const maxDuration = 60;
```

**이유: 후보 4장 병렬 생성은 수십 초가 걸린다(ADR-001). Vercel 서버리스 함수 기본 타임아웃은 10초이므로, 이 선언이 없으면 정상 요청이 100% 타임아웃된다.** 이 줄을 빠뜨리지 마라.

`POST` 핸들러를 만든다. `multipart/form-data`를 받는다.

입력 필드:

| 필드 | 타입 | 필수 | 검증 |
|------|------|------|------|
| `prompt` | string | 필수 | `validatePrompt` |
| `headline` | string | 선택 | 검증 없음 (길이는 권장일 뿐 차단 아님) |
| `referenceImage` | File | 선택 | `validateReferenceImage` |
| `count` | number | 선택 | 기본값 2, `validateCount` |

처리 흐름:

1. FormData를 파싱한다.
2. **검증은 `src/lib/validate-brief.ts`를 import해서 수행한다.** 라우트 안에서 MIME 목록·용량 상한·후보 수 범위를 다시 적지 마라 (ADR-006).
3. `buildThumbnailPrompt({ prompt, headline })`로 완성된 프롬프트를 만든다.
4. `generateThumbnails({ prompt: 완성된프롬프트, referenceImage, count, signal: request.signal })`를 호출한다. **`request.signal`을 반드시 전달한다** (ADR-005).
5. 성공 시 `200`과 `ThumbnailGenerationResult`(`{ thumbnails, failedCount }`)를 JSON으로 반환한다.

### 2. 에러 응답 규격 — 이 step의 핵심

**모든 에러 응답 본문은 `{ code, message }`(`ThumbnailErrorBody`)로 통일한다.** code ↔ HTTP 매핑은 `USER_FLOW.md` §5 표를 그대로 따른다:

| code | HTTP |
|---|---|
| `EMPTY_PROMPT` | 400 |
| `INVALID_COUNT` | 400 |
| `UNSUPPORTED_IMAGE_TYPE` | 400 |
| `IMAGE_TOO_LARGE` | 400 |
| `PROMPT_REJECTED` | 422 |
| `RATE_LIMITED` | 429 |
| `UPSTREAM_FAILED` | 502 |
| `MISSING_API_KEY` | 500 |

`TIMEOUT`(504)은 이 표에 없다. **라우트가 만들지 않기 때문이다** — `maxDuration`을 넘기면 플랫폼이 함수를 죽이므로 핸들러가 응답 본문을 만들 기회가 없다. 클라이언트는 본문 없는 504를 받고, 그 해석은 step 7이 담당한다. 여기서 504를 억지로 만들려고 자체 타이머를 걸지 마라.

추가 규칙:

- 검증 함수가 반환한 code를 **그대로** 응답에 담는다. 라우트가 code를 새로 만들지 마라.
- `ThumbnailServiceError`를 잡아 `error.code`로 상태 코드를 결정한다. **알 수 없는 예외는 `UPSTREAM_FAILED` / 502**로 처리한다.
- `request.signal`이 abort된 경우 JSON 에러 본문을 만들려 하지 마라. 이유: 클라이언트가 이미 연결을 끊었고, UI는 취소를 에러가 아닌 일반 안내로 다룬다 (`USER_FLOW.md` §4.3).
- `message`는 **디버깅·로깅용**이다. UI는 code로 분기해 자체 문구를 쓰므로, 여기에 완성된 한국어 UX 문구를 넣으려 애쓰지 마라.

### 3. 테스트를 먼저 작성하라 — `src/app/api/thumbnails/route.test.ts`

`tdd-guard` 훅이 테스트 없는 소스 작성을 차단한다. 테스트 파일을 먼저 만들어라.

`src/services/openai-image.ts`를 mock한다. 테스트 케이스:
- `prompt` 누락/공백 → 400 + `code === "EMPTY_PROMPT"`
- `count`가 1 또는 5 → 400 + `code === "INVALID_COUNT"`
- `referenceImage` MIME 타입이 허용 목록 밖 → 400 + `code === "UNSUPPORTED_IMAGE_TYPE"`
- 정상 요청 → 200, 본문에 `thumbnails`와 `failedCount` 포함
- 서비스가 `PROMPT_REJECTED`로 throw → 422 + 같은 code
- 서비스가 `RATE_LIMITED`로 throw → 429
- 서비스가 `MISSING_API_KEY`로 throw → 500
- 서비스가 알 수 없는 예외로 throw → 502 + `code === "UPSTREAM_FAILED"`
- 정상 요청 시 `buildThumbnailPrompt`를 거친 프롬프트가 서비스에 전달된다 (원문 `prompt`가 그대로 넘어가면 실패)
- 정상 요청 시 `signal`이 서비스에 전달된다
- `count` 미지정 시 기본값 2로 서비스가 호출된다

## Acceptance Criteria

```bash
npm run lint
npm run build
npm test
```

## 검증 절차

1. 위 AC 커맨드를 실행한다.
2. 아키텍처 체크리스트를 확인한다:
   - API 라우트가 `src/app/api/thumbnails/route.ts`에 있는가? (`ARCHITECTURE.md`)
   - **`export const maxDuration = 60`이 선언되어 있는가?** (ADR-005)
   - 검증을 `validate-brief.ts`에서 import해 쓰는가, 라우트에서 재구현하지 않았는가? (ADR-006)
   - 에러 본문이 전부 `{ code, message }` 규격인가?
   - OpenAI 호출이 라우트 핸들러 경유로만 일어나는가? (`CLAUDE.md` CRITICAL)
   - 결과를 서버에 저장하지 않는가? (ADR-004)
3. 결과에 따라 `phases/0-mvp/index.json`의 step 4를 업데이트한다:
   - 성공 → `"status": "completed"`, `"summary"`에 엔드포인트 경로, 받는 필드 이름, code↔상태코드 매핑, `maxDuration` 값을 한 줄로 요약
   - 수정 3회 시도 후에도 실패 → `"status": "error"` + `"error_message"`
   - 사용자 개입 필요 → `"status": "blocked"` + `"blocked_reason"` 후 즉시 중단

## 금지사항

- `maxDuration` 선언을 생략하지 마라. 이유: Vercel 기본 10초에서 정상 요청이 타임아웃된다.
- 검증 규칙(MIME 목록, 25MB, 후보 수 범위)을 라우트에 다시 적지 마라. 이유: 규칙이 두 곳에 갈라지면 클라이언트 즉시 피드백과 서버 응답이 어긋난다 (ADR-006).
- 프롬프트 조립 로직을 라우트에 다시 구현하지 마라. `buildThumbnailPrompt`를 호출하라. 이유: 로직이 갈라지면 문구 주입 CRITICAL 규칙이 깨진다.
- 서버에서 자동 재시도를 하지 마라. 이유: 호출당 과금이며 재시도는 사용자가 누른다.
- 에러 본문을 평문 문자열이나 `{ error: "..." }` 같은 다른 형태로 반환하지 마라. 이유: UI가 code로 분기한다.
- 인증·세션·rate limit을 추가하지 마라. 이유: MVP 제외 사항이다 (`PRD.md`).
- 생성 결과를 DB·파일·캐시에 저장하지 마라. 이유: ADR-004 상태 비저장 결정.
- React 컴포넌트를 만들지 마라. 이유: step 5~7의 범위다.
- 기존 테스트를 깨뜨리지 마라
