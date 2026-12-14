# Step 5: ui-form

## 읽어야 할 파일

먼저 아래 파일들을 읽고 프로젝트의 아키텍처와 설계 의도를 파악하라:

- `/CLAUDE.md`
- `/docs/PRD.md` (입력/출력 표)
- `/docs/ARCHITECTURE.md`
- `/docs/UI_GUIDE.md` — **시각 스타일은 이 문서를 그대로 따른다**
- `/docs/USER_FLOW.md` — **§4.1 진입, §4.2 입력, §6 키보드. 확정 문구를 그대로 쓴다**
- step 1에서 생성된 `src/types/thumbnail.ts`, `src/lib/validate-brief.ts`, `src/lib/error-messages.ts`
- step 0에서 생성된 `src/app/page.tsx`

`validate-brief.ts`의 실제 export 이름을 읽고 그대로 호출하라. 검증 규칙을 컴포넌트에 다시 적지 마라.

## 작업

### 1. 생성 폼 컴포넌트 — `src/components/ThumbnailForm.tsx`

Client Component다. 파일 맨 위에 `"use client"`를 넣는다.

```tsx
interface ThumbnailFormProps {
  onSubmit: (brief: ThumbnailBrief, referenceImage: File | null) => void;
  isGenerating: boolean;
}
```

**이 컴포넌트는 `fetch`를 하지 않는다.** 입력을 모아 `onSubmit`으로 넘길 뿐이다. 네트워크 호출과 상태 머신은 step 7의 오케스트레이터가 소유한다. 이유: 상태 머신과 폼이 한 파일에 섞이면 취소·에러 복구·결과 누적을 테스트할 수 없다.

### 2. 필드와 동작

| 필드 | 요소 | 동작 |
|------|------|------|
| 프롬프트 | `textarea` (필수) | 마운트 시 포커스. 공백뿐이면 생성 버튼 `disabled` |
| 썸네일 문구 | `input` (선택) | `isHeadlineTooLong`이 `true`면 경고 표시. **차단하지 않는다** |
| 참고 이미지 | `input[type=file]` | `accept="image/png,image/jpeg,image/webp"` |
| 후보 수 | 2 / 3 / 4 선택 | 기본값 2 |

**참고 이미지 즉시 피드백** (`USER_FLOW.md` §4.2):

- 파일 선택 **직후** `validateReferenceImage({ type, size })`로 검증한다.
- 위반이면 **파일 입력을 비우고** 그 자리에 사유를 표시한다. 서버로 보내지 않는다. 이유: 수십 초 기다린 뒤 "이미지가 너무 큽니다"를 듣는 것이 이 제품 최악의 경험이다.
- 정상이면 **파일명 + 미리보기 + "제거" 버튼**을 표시한다. 미리보기는 `URL.createObjectURL`로 만들고, 파일이 바뀌거나 언마운트될 때 `URL.revokeObjectURL`로 해제한다.

**문구 출처**

이미지 위반 문구는 **직접 적지 마라.** `src/lib/error-messages.ts`의 `ERROR_MESSAGES[code]`를 쓴다. 검증 함수가 반환한 코드를 그대로 키로 넣으면 된다. 이유: 같은 코드에 대해 폼과 스튜디오(step 7)가 각자 문구를 들고 있으면 같은 상황에서 다른 말이 나온다 (ADR-006).

`ERROR_MESSAGES`에 없는, 이 폼에만 있는 문구 2개는 여기서 직접 쓴다 (에러 코드가 아니라 안내문이다):

| 위치 | 문구 |
|------|------|
| 문구 길이 경고 | `문구가 길면 모델이 줄이거나 흘려 쓸 수 있습니다. 20자 이내를 권장합니다.` |
| 후보 수 보조 텍스트 | `많이 뽑을수록 비용과 시간이 늘어납니다.` |

### 3. 예시 프롬프트 칩 3개

폼 아래에 칩 3개를 둔다. 클릭하면 **프롬프트 textarea를 그 예시로 덮어쓴다.** 확인 모달·토스트 없음.

| 칩 라벨 | 채워 넣을 프롬프트 (그대로 사용) |
|---------|----------------------------------|
| 리뷰 영상 | `어두운 단색 배경에 제품 하나만 중앙에서 약간 왼쪽에 크게 배치. 강한 측면 조명으로 제품 윤곽을 살리고, 오른쪽은 문구를 넣을 수 있게 비워둬.` |
| 브이로그 | `해질녘 도시 골목, 따뜻한 주황빛 역광. 인물은 왼쪽 아래에 작게, 위쪽 하늘은 넓게 비워서 문구 자리를 만들어줘.` |
| 정보·강의 | `짙은 남색 배경에 굵은 도형 하나로 주제를 상징. 장식 없이 단순하게, 왼쪽 절반은 문구용으로 비워둬.` |

칩은 `button` 요소로 만든다. `isGenerating`일 때 `disabled`.

### 4. 키보드와 접근성 (`USER_FLOW.md` §6)

- 프롬프트 textarea에서 `Cmd/Ctrl + Enter` → 제출. **단독 `Enter`는 줄바꿈**이어야 한다.
- `isGenerating`이면 **모든 입력과 버튼을 `disabled`** 로 둔다. 이유: 중복 제출은 그대로 중복 과금이다.
- 입력 위반 메시지에 `role="alert"`.

### 5. 테스트를 먼저 작성하라 — `src/components/ThumbnailForm.test.tsx`

`tdd-guard` 훅이 테스트 없는 소스 작성을 차단한다. 테스트 파일을 먼저 만들어라.

`@testing-library/react`와 `@testing-library/user-event`를 쓴다. 테스트 케이스:
- 프롬프트가 공백뿐이면 생성 버튼이 `disabled`이고 `onSubmit`이 호출되지 않는다
- 제출 시 `onSubmit`이 `{ prompt, headline, count }`와 파일로 호출된다
- 예시 칩을 클릭하면 textarea 값이 해당 예시 문자열로 바뀐다
- 허용되지 않는 타입의 파일을 선택하면 즉시 메시지가 뜨고 `onSubmit` 호출 없이 파일이 비워진다
- 25MB 초과 파일을 선택하면 즉시 용량 메시지가 뜬다
- 정상 파일을 선택하면 파일명이 표시되고, "제거"를 누르면 사라진다
- 21자 문구를 입력하면 경고가 뜨지만 생성 버튼은 여전히 활성이다
- `isGenerating=true`면 모든 입력과 버튼이 `disabled`다
- textarea에서 `Ctrl+Enter`로 제출되고, 단독 `Enter`로는 제출되지 않는다

## Acceptance Criteria

```bash
npm run lint
npm run build
npm test
```

## 검증 절차

1. 위 AC 커맨드를 실행한다.
2. 아키텍처 체크리스트를 확인한다:
   - 컴포넌트가 `src/components/`에 있는가?
   - 폼이 `fetch`를 하지 않는가? (네트워크는 step 7 소유)
   - 검증을 `validate-brief.ts`에서 import해 쓰는가? (ADR-006)
   - 클라이언트에서 OpenAI를 직접 호출하지 않는가? (`CLAUDE.md` CRITICAL)
   - `UI_GUIDE.md`의 색상·버튼·입력 필드 클래스를 따르고, 금지된 안티패턴을 쓰지 않았는가?
   - `USER_FLOW.md`의 확정 문구와 예시 프롬프트를 **글자 그대로** 썼는가?
3. 결과에 따라 `phases/0-mvp/index.json`의 step 5를 업데이트한다:
   - 성공 → `"status": "completed"`, `"summary"`에 컴포넌트 경로와 props 시그니처(`onSubmit`/`isGenerating`)를 한 줄로 요약
   - 수정 3회 시도 후에도 실패 → `"status": "error"` + `"error_message"`
   - 사용자 개입 필요 → `"status": "blocked"` + `"blocked_reason"` 후 즉시 중단

## 금지사항

- 폼 안에서 `fetch`를 호출하지 마라. 이유: 상태 머신·취소·에러 복구가 step 7의 오케스트레이터에 모여 있어야 테스트할 수 있다.
- 검증 규칙(MIME 목록, 25MB, 후보 수 범위, 20자)을 컴포넌트에 숫자로 다시 적지 마라. `validate-brief.ts`의 상수를 import하라. 이유: ADR-006.
- 에러 코드에 해당하는 문구를 컴포넌트에 직접 적지 마라. `ERROR_MESSAGES`를 쓰라. 이유: 같은 코드의 문구가 step 7에도 생겨 어긋난다.
- 문구 길이 초과로 제출을 막지 마라. 경고일 뿐이다. 이유: 긴 문구를 쓸지는 사용자가 결정한다.
- 결과 그리드·후보 선택·다운로드 UI를 만들지 마라. 이유: step 6의 범위다.
- 에러 배너·로딩 스켈레톤·경과 시간 표시를 만들지 마라. 이유: step 7의 범위다. 여기서 만들면 두 곳에 생긴다.
- `UI_GUIDE.md`의 "AI 슬롭 안티패턴" 표에 있는 것(글래스 블러, 그라데이션 텍스트, 글로우, 보라색 등)을 쓰지 마라.
- 브랜드 색상이나 가이드에 없는 색상을 새로 도입하지 마라.
- 클라이언트 코드에서 `OPENAI_API_KEY`를 참조하지 마라. 이유: 브라우저에 키가 노출된다.
- 기존 테스트를 깨뜨리지 마라
