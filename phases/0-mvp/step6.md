# Step 6: ui-results

## 읽어야 할 파일

먼저 아래 파일들을 읽고 프로젝트의 아키텍처와 설계 의도를 파악하라:

- `/CLAUDE.md`
- `/docs/PRD.md`
- `/docs/ARCHITECTURE.md`
- `/docs/ADR.md` (특히 ADR-003 부분 실패, ADR-004·ADR-007 상태 보관)
- `/docs/UI_GUIDE.md` — **특히 "썸네일 결과 그리드" 항목**
- `/docs/USER_FLOW.md` — **§4.3 대기, §4.4 결과, §4.5 부분 실패. 확정 문구를 그대로 쓴다**
- step 1에서 생성된 `src/types/thumbnail.ts` (`ThumbnailBatch`, `GeneratedThumbnail`)
- step 5에서 생성된 `src/components/ThumbnailForm.tsx`

`ThumbnailBatch` 타입의 실제 필드 이름을 읽고 그대로 쓰라. 타입을 재정의하지 마라.

## 작업

### 1. 결과 목록 컴포넌트 — `src/components/ThumbnailResults.tsx`

Client Component다. 파일 맨 위에 `"use client"`를 넣는다.

```tsx
interface ThumbnailResultsProps {
  batches: ThumbnailBatch[];        // 최신 묶음이 맨 앞 (index 0)
  selectedId: string | null;        // 전체 묶음을 통틀어 선택된 후보 1개
  onSelect: (thumbnailId: string) => void;
  pendingCount: number;             // 0이면 스켈레톤 없음. >0이면 그 수만큼 스켈레톤
  elapsedSeconds: number;           // 생성 중 경과 초
}
```

**이 컴포넌트는 상태를 갖지 않는다.** 선택은 콜백으로 위임한다. 이유: 상태 머신은 step 7의 오케스트레이터가 단독 소유한다.

### 2. 렌더링 규칙

**생성 중 스켈레톤** (`pendingCount > 0`, `USER_FLOW.md` §4.3)

- 목록 **맨 위**에 `aspect-video` 빈 칸을 `pendingCount`개 렌더한다. 이유: 몇 장이 올지 보여주면 기다림의 끝이 예측된다.
- 그 위에 경과 시간을 표시한다. 확정 문구: `생성 중… {elapsedSeconds}초 경과 (보통 20~40초 걸립니다)`
- 경과 시간 영역에 `aria-live="polite"`.
- **진행률 바를 만들지 마라.** 이유: 업스트림이 진행률을 주지 않으므로 가짜 진행률이 된다.
- **스켈레톤이 떠 있어도 아래의 기존 묶음은 그대로 보이고 다운로드도 가능해야 한다.**

**묶음 목록** (`USER_FLOW.md` §4.4)

- `batches`를 받은 순서대로 렌더한다 (정렬하지 마라 — 호출자가 최신순으로 넘긴다).
- 각 묶음 헤더에 생성 시각(`createdAt`을 `HH:mm`으로)과, `headline`이 있으면 그 문구를 함께 표시한다. 이유: 세 번째 재생성쯤 되면 어떤 묶음이 어떤 입력이었는지 구분이 안 된다.
- 묶음 안의 후보는 2열 그리드(`gap-4`), 각 후보는 `aspect-video`로 16:9 유지.
- 선택된 후보만 `border-white`, 나머지는 `border-neutral-800`.
- 후보는 **`button` 요소로 만든다. `div` + `onClick` 금지.** 이유: Tab 이동과 Enter/Space 선택이 동작해야 한다 (`USER_FLOW.md` §6).
- 이미지 `alt="생성된 썸네일 후보 {순번}"`.

**다운로드**

- 선택된 후보 1개를 내려받는 버튼을 둔다. `<a download>`를 쓰고 `href`는 해당 후보의 `dataUrl`.
- 파일명: `thumbnail-{batch순번}-{후보순번}.png`
- **선택된 후보가 없으면 다운로드를 `disabled`로 둔다. 자동으로 첫 번째를 선택해두지 마라.** 이유: 고르는 것이 이 제품의 핵심 행위다.

**부분 실패 배너** (`USER_FLOW.md` §4.5)

- `batch.failedCount > 0`인 묶음은 **그 묶음 바로 위에** 배너를 둔다. 전역 에러 영역과 섞지 마라.
- 확정 문구: `요청한 {batch.requestedCount}장 중 {batch.failedCount}장은 생성에 실패했습니다.`
- **배너에 버튼을 두지 마라.** 설명까지가 이 배너의 역할이다. 부족하면 사용자가 폼에서 다시 생성하면 되고, 결과는 누적되므로 이번 묶음을 잃지 않는다 (ADR-007).

**빈 상태**

- `batches`가 비어 있고 `pendingCount === 0`이면 확정 문구 한 줄: `생성하면 여기에 후보가 표시됩니다.` 보조 텍스트 색상. 아이콘·일러스트 없음.

### 3. 테스트를 먼저 작성하라 — `src/components/ThumbnailResults.test.tsx`

`tdd-guard` 훅이 테스트 없는 소스 작성을 차단한다. 테스트 파일을 먼저 만들어라.

`@testing-library/react`를 쓴다. 테스트 케이스:
- `batches`의 모든 묶음의 모든 후보가 렌더링된다
- 묶음은 넘어온 순서대로 렌더링된다 (첫 묶음이 위)
- 후보를 클릭하면 `onSelect`가 그 후보의 id로 호출된다
- `selectedId`와 일치하는 후보만 선택 스타일을 갖는다
- 후보가 `button` 역할(role)로 렌더링된다
- `selectedId`가 `null`이면 다운로드가 `disabled`
- 다운로드 링크의 `href`가 선택된 후보의 `dataUrl`과 일치하고 `download` 속성이 있다
- `failedCount > 0`인 묶음에만 실패 배너가 뜨고, `failedCount === 0`인 묶음에는 뜨지 않는다
- `pendingCount=3`이면 스켈레톤 3개와 경과 시간 문구가 렌더되고, **기존 묶음도 함께 보인다**
- `batches`가 비고 `pendingCount=0`이면 빈 상태 문구가 뜬다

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
   - 컴포넌트가 자체 상태를 갖지 않고 콜백으로 위임하는가?
   - 후보가 `button` 요소인가? (`USER_FLOW.md` §6)
   - `UI_GUIDE.md`의 그리드·색상 규칙과 금지된 안티패턴을 지켰는가?
   - `USER_FLOW.md`의 확정 문구를 글자 그대로 썼는가?
   - 결과를 서버에 저장하지 않고 브라우저에서만 다루는가? (ADR-004)
3. 결과에 따라 `phases/0-mvp/index.json`의 step 6을 업데이트한다:
   - 성공 → `"status": "completed"`, `"summary"`에 컴포넌트 경로와 props 시그니처 전체를 한 줄로 요약
   - 수정 3회 시도 후에도 실패 → `"status": "error"` + `"error_message"`
   - 사용자 개입 필요 → `"status": "blocked"` + `"blocked_reason"` 후 즉시 중단

## 금지사항

- 이 컴포넌트 안에서 `fetch`를 호출하지 마라. 이유: 네트워크와 상태 머신은 step 7의 오케스트레이터 소유다.
- `useState`로 선택 상태를 내부에 두지 마라. `selectedId` prop과 `onSelect` 콜백을 쓰라. 이유: 선택은 묶음 경계를 넘나들며 오케스트레이터가 알아야 한다.
- 진행률 바·퍼센트를 만들지 마라. 이유: 업스트림이 진행률을 주지 않아 가짜가 된다.
- 생성 중일 때 기존 묶음을 숨기거나 치우지 마라. 이유: 새로 뽑는 동안 이전 후보와 비교하는 것이 사용자의 실제 행동이다.
- 자동으로 첫 후보를 선택해두지 마라. 이유: 고르는 행위가 이 제품의 핵심이다.
- 부분 실패 배너에 재생성·부족분 채우기 버튼을 만들지 마라. 이유: 결과 누적이 같은 목적을 이미 달성하므로, 특정 묶음을 지목해 결과를 덧붙이는 로직은 MVP에서 값을 하지 못한다 (ADR-007).
- 썸네일 편집 기능(문구 위치 조정, 크롭, 필터 등)을 만들지 마라. 이유: MVP 제외 사항이다 (`PRD.md`).
- 생성 이력·갤러리·localStorage 보관을 추가하지 마라. 이유: ADR-004·ADR-007 — 누적은 메모리 내 세션 한정이다.
- 결과를 서버에 업로드하지 마라.
- `UI_GUIDE.md`의 "AI 슬롭 안티패턴" 표에 있는 것을 쓰지 마라.
- 기존 테스트를 깨뜨리지 마라
