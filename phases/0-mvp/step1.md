# Step 1: core-contract

## 읽어야 할 파일

먼저 아래 파일들을 읽고 프로젝트의 아키텍처와 설계 의도를 파악하라:

- `/CLAUDE.md`
- `/docs/PRD.md`
- `/docs/ARCHITECTURE.md`
- `/docs/ADR.md` (특히 ADR-006)
- `/docs/USER_FLOW.md` — **§5 에러 분류표가 이 step의 핵심 입력이다**
- step 0에서 생성된 `package.json`, `tsconfig.json`, `vitest.config.ts`

step 0에서 만들어진 설정을 꼼꼼히 읽고, 테스트 러너와 `@/*` 경로 alias가 어떻게 구성되어 있는지 이해한 뒤 작업하라.

이 step은 **이후 모든 step이 공유하는 계약(타입 + 검증 규칙)** 을 만든다. 여기서 정한 이름이 step 3·4·5·6·7에서 그대로 쓰인다.

## 작업

### 1. 도메인 타입 — `src/types/thumbnail.ts`

타입만 정의한다. 함수·상수·로직을 넣지 마라.

```ts
export interface ThumbnailBrief {
  prompt: string;      // 사용자가 쓴 자연어 브리프 (필수)
  headline?: string;   // 썸네일에 넣을 문구 (선택)
  count: number;       // 생성할 후보 수 (2~4)
}

export interface GeneratedThumbnail {
  id: string;
  dataUrl: string;     // data:image/png;base64,...
}

export interface ThumbnailGenerationResult {
  thumbnails: GeneratedThumbnail[];
  failedCount: number;
}

// USER_FLOW.md §5 표의 code 열과 1:1로 일치해야 한다
export type ThumbnailErrorCode =
  | "EMPTY_PROMPT"
  | "INVALID_COUNT"
  | "UNSUPPORTED_IMAGE_TYPE"
  | "IMAGE_TOO_LARGE"
  | "PROMPT_REJECTED"
  | "RATE_LIMITED"
  | "UPSTREAM_FAILED"
  | "TIMEOUT"
  | "MISSING_API_KEY"
  | "NETWORK";

export interface ThumbnailErrorBody {
  code: ThumbnailErrorCode;
  message: string;     // 로깅·디버깅용. UI는 이 값을 그대로 보여주지 않는다
}

// 한 번의 생성 요청으로 만들어진 결과 묶음 (ADR-007)
export interface ThumbnailBatch {
  id: string;
  createdAt: number;           // Date.now()
  requestedCount: number;      // 사용자가 요청했던 후보 수
  headline?: string;           // 이 묶음을 만들 때 쓴 문구 (묶음 헤더 표시용)
  thumbnails: GeneratedThumbnail[];
  failedCount: number;
}

export type GenerationState = "idle" | "generating" | "error";
```

`ThumbnailErrorCode`는 **반드시 10개 전부** 정의하라. 하나라도 빠지면 해당 에러의 복구 동선이 구현되지 않는다.

### 2. 입력 검증 — `src/lib/validate-brief.ts`

클라이언트(폼)와 서버(API 라우트)가 **같이 import하는 단일 검증 모듈**이다 (ADR-006).

```ts
export const MAX_IMAGE_BYTES: number;          // 25 * 1024 * 1024
export const ALLOWED_IMAGE_TYPES: readonly string[];  // png, jpeg, webp
export const MIN_COUNT: number;                // 2
export const MAX_COUNT: number;                // 4
export const RECOMMENDED_HEADLINE_LENGTH: number;  // 20

// 위반이 없으면 null을 반환한다
export function validatePrompt(prompt: string): ThumbnailErrorCode | null;
export function validateCount(count: number): ThumbnailErrorCode | null;
export function validateReferenceImage(
  file: { type: string; size: number } | null | undefined
): ThumbnailErrorCode | null;

// 경고일 뿐 차단이 아니다. 길면 true
export function isHeadlineTooLong(headline: string | undefined): boolean;
```

반드시 지킬 규칙:

- **순수 함수여야 한다.** 네트워크·파일 I/O·`process.env` 접근·React import를 넣지 마라. 이유: 클라이언트 번들에도 들어가고, 테스트가 불안정해진다.
- **사용자에게 보여줄 문구를 이 모듈에 두지 마라.** 에러 *코드*만 반환한다. 문구는 UI 레이어(step 7)가 단독으로 소유한다. 이유: 문구가 두 곳에 생기면 반드시 어긋난다.
- `validateReferenceImage`는 `File`이 아니라 `{ type, size }` 구조만 받는다. 이유: Node 테스트 환경에서 `File`을 만들지 않고도 검증할 수 있어야 한다.
- 프롬프트는 `trim()` 후 비어 있으면 `"EMPTY_PROMPT"`.
- `count`가 정수가 아니거나 2~4 밖이면 `"INVALID_COUNT"`.
- 이미지 타입이 허용 목록 밖이면 `"UNSUPPORTED_IMAGE_TYPE"`, 용량 초과면 `"IMAGE_TOO_LARGE"`. 타입과 용량이 둘 다 위반이면 타입 위반을 우선 반환한다.
- 이미지가 `null`/`undefined`면 `null`을 반환한다 (선택 입력이다).

### 3. 에러 문구 — `src/lib/error-messages.ts`

코드 → 사용자 문구 매핑을 **이 파일 한 곳에만** 둔다 (ADR-006).

```ts
export const ERROR_MESSAGES: Record<ThumbnailErrorCode, string>;
```

문구는 `/docs/USER_FLOW.md` §5 표의 "사용자에게 보이는 문구" 열을 **글자 그대로** 옮긴다. 10개 코드 전부에 대한 항목이 있어야 한다 (`Record`이므로 하나라도 빠지면 컴파일 에러가 난다 — 그게 이 타입을 쓰는 이유다).

왜 한 곳에 모으는가: 폼은 입력 위반을 즉시 보여주고(step 5), 스튜디오는 응답 에러를 보여준다(step 7). 두 컴포넌트가 같은 코드에 대해 각자 문구를 들고 있으면 같은 상황에서 다른 말이 나온다.

### 4. 테스트를 먼저 작성하라 — `src/lib/validate-brief.test.ts`

`scripts/hooks/tdd-guard.sh` 훅이 테스트 파일 없는 소스 작성을 차단한다. 반드시 `validate-brief.test.ts`를 먼저 만든 뒤 `validate-brief.ts`를 작성하라. `error-messages.ts`도 같은 훅의 대상이므로 `src/lib/error-messages.test.ts`를 먼저 만들어라 — `ThumbnailErrorCode` 10개가 모두 키로 존재하고 값이 빈 문자열이 아님을 확인하는 테스트 하나면 충분하다. (`src/types/`는 훅 예외라 테스트가 필요 없다.)

`validate-brief.test.ts` 테스트 케이스:
- 공백만 있는 프롬프트 → `"EMPTY_PROMPT"`, 정상 프롬프트 → `null`
- `count` 1, 5, 2.5 → `"INVALID_COUNT"` / 2, 3, 4 → `null`
- 이미지 타입 `image/gif` → `"UNSUPPORTED_IMAGE_TYPE"`
- 이미지 크기 25MB 초과 → `"IMAGE_TOO_LARGE"`, 정확히 25MB → `null`
- 타입·용량 동시 위반 → `"UNSUPPORTED_IMAGE_TYPE"`
- 이미지가 `null`/`undefined` → `null`
- 21자 문구 → `isHeadlineTooLong`이 `true`, 20자 → `false`, `undefined` → `false`

## Acceptance Criteria

```bash
npm run lint
npm run build
npm test
```

## 검증 절차

1. 위 AC 커맨드를 실행한다.
2. 아키텍처 체크리스트를 확인한다:
   - 타입은 `src/types/`, 순수 유틸은 `src/lib/`에 있는가? (`ARCHITECTURE.md`)
   - `ThumbnailErrorCode`가 `USER_FLOW.md` §5 표의 code 10개와 정확히 일치하는가?
   - `validate-brief.ts`에 사용자 문구·네트워크·React가 없는가? (ADR-006)
   - `ERROR_MESSAGES`의 문구가 `USER_FLOW.md` §5 표와 글자 그대로 일치하는가?
3. 결과에 따라 `phases/0-mvp/index.json`의 step 1을 업데이트한다:
   - 성공 → `"status": "completed"`, `"summary"`에 정의한 타입 이름 전부와 `validate-brief.ts`의 export 목록을 한 줄로 요약
   - 수정 3회 시도 후에도 실패 → `"status": "error"` + `"error_message"`
   - 사용자 개입 필요 → `"status": "blocked"` + `"blocked_reason"` 후 즉시 중단

## 금지사항

- `validate-brief.ts`에 사용자 문구를 두지 마라. 검증은 코드만 반환하고, 문구는 전부 `error-messages.ts`에 있다. 이유: 검증 규칙과 문구가 한 파일에 섞이면 서버에서도 한국어 UX 문구를 끌고 들어오게 된다.
- `error-messages.ts`에 문구 외의 것(분기 로직, 포맷팅 함수, 컴포넌트)을 넣지 마라. 이유: 매핑 테이블 하나면 충분하다.
- 프롬프트 조립 로직을 작성하지 마라. 이유: step 2의 범위다.
- OpenAI API 호출 코드를 작성하지 마라. 이유: step 3의 범위다.
- React 컴포넌트를 만들지 마라. 이유: step 5~7의 범위다.
- `src/types/`에 함수·상수·로직을 넣지 마라. 이유: 타입 전용 디렉토리다.
- 기존 테스트를 깨뜨리지 마라
