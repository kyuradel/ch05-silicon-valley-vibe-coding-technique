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

- **썸네일 최적화 지시를 항상 포함한다**: 유튜브 썸네일 맥락, 고대비, 시선을 한 곳에 집중시키는 단일 주제. 이 지시는 `headline` 유무와 무관하게 항상 들어간다.

- **CRITICAL — 여백 지시는 `headline` 유무로 분기한다. 두 지시를 동시에 넣지 마라.**

  | 조건 | 넣어야 할 지시 |
  |---|---|
  | `headline` 없음 | "문구를 넣을 여백을 한쪽에 비워 둔다" (사용자가 나중에 직접 문구를 얹는다) |
  | `headline` 있음 | "한쪽에 문구를 놓을 공간을 확보하고, **그 자리에 아래 문구를 크고 굵게 그려 넣는다**" |

  이유: 실제 생성 결과로 확인된 결함이다. "여백을 비워 둔다"와 "문구를 렌더링한다"를 함께 주면 모델이 여백 쪽을 따라 **문구를 아예 그리지 않거나 전혀 다른 문구를 그린다.** 실측에서 문구를 지정한 4장 중 4장이 문구 없이 생성됐다. 비워 두라는 지시는 문구가 없을 때만 참이다.

- **`headline`이 있으면** 그 문구를 따옴표로 감싸 **정확한 문자열로 주입**하고, 아래를 명시한다 (`CLAUDE.md` CRITICAL 규칙):
  - 이 문구를 **이미지 안에 실제로 그려 넣어라**. 문구를 생략하지 마라.
  - 번역·의역·변형·축약하지 마라. 오탈자·띄어쓰기 변경도 허용하지 않는다.
  - 따옴표 자체는 그리지 않는다.

  "렌더링한다"만 적지 마라. 모델이 그것을 "문구를 그릴지 말지는 재량"으로 읽는다. **그려 넣으라는 지시를 명령형으로 분명히 적어라.**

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
- 고대비·단일 주제 지시는 `headline` 유무와 무관하게 항상 포함된다
- **`headline`이 있으면 "비워 둔다" 계열의 여백 지시가 결과에 포함되지 않는다** — 문구 렌더링 지시와 충돌하기 때문이다
- **`headline`이 없으면 "비워 둔다" 여백 지시가 포함된다**
- **`headline`이 있으면 문구를 이미지에 그려 넣으라는 명령형 지시가 포함된다**

마지막 세 케이스는 실제 생성 결함을 재현해 막는 회귀 테스트다. 빠뜨리지 마라.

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
