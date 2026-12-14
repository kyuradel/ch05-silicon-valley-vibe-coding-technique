# 아키텍처

## 디렉토리 구조
```
src/
├── app/
│   ├── page.tsx                      # Server Component. ThumbnailStudio를 렌더하기만 한다
│   └── api/thumbnails/route.ts       # POST — 썸네일 생성 엔드포인트 (maxDuration = 60)
├── components/
│   ├── ThumbnailStudio.tsx           # Client. 화면 상태 머신 소유 (폼 ↔ 결과 오케스트레이터)
│   ├── ThumbnailForm.tsx             # Client. 입력 + 즉시 피드백. fetch는 하지 않는다
│   └── ThumbnailResults.tsx          # Client. 결과 묶음 목록 + 선택 + 다운로드
├── types/                            # 요청·응답·도메인 타입, 에러 코드, 화면 상태 타입
├── lib/
│   ├── build-prompt.ts               # 프롬프트 조립 (순수)
│   ├── validate-brief.ts             # 입력 검증 규칙 (순수) — 클라이언트·서버 공유
│   └── error-messages.ts             # 에러 코드 → 사용자 문구 (유일한 출처)
└── services/
    └── openai-image.ts               # gpt-image-2 호출 래퍼
```

## 패턴
Server Component 기본. 폼 입력과 결과 선택처럼 인터랙션이 필요한 곳만 Client Component로 만든다. OpenAI 호출은 전부 API 라우트에서만 수행한다.

화면 상태(생성 중 여부, 결과 묶음, 선택된 후보, 에러)는 `ThumbnailStudio`가 단독으로 소유한다. `page.tsx`에 상태를 두지 않는다 — Server Component로 유지해야 하고, 상태 머신은 테스트 대상이어야 하기 때문이다. `ThumbnailForm`과 `ThumbnailResults`는 상태를 갖지 않고 콜백으로 위임한다.

## 데이터 흐름
```
사용자 입력 (프롬프트[필수] + 문구[선택] + 참고 이미지[선택] + 후보 수 2~4)
  → ThumbnailForm: validate-brief.ts로 즉시 검증 (위반 시 서버 왕복 없이 거절)
  → ThumbnailStudio: multipart/form-data 조립 + AbortController 생성
  → POST /api/thumbnails
  → 라우트: validate-brief.ts로 재검증 (같은 모듈, ADR-006)
  → 프롬프트 빌더 (썸네일 최적화 지시 + 문구를 정확한 문자열로 주입)
  → gpt-image-2 호출 N개 병렬 (1280x720, request.signal 전달)
  → 성공: { thumbnails, failedCount }  (부분 실패 허용)
  → 실패: { code, message }            (code는 ThumbnailErrorCode)
  → ThumbnailStudio: code별 문구·복구 버튼 결정 / 성공 시 새 묶음을 목록 맨 위에 추가
  → ThumbnailResults에서 후보 선택 → 다운로드
```

에러 코드와 HTTP 상태의 매핑, 코드별 사용자 문구와 복구 액션은 `USER_FLOW.md` §5가 단일 기준이다.

## 상태 관리
서버 상태 없음 (stateless). 폼 입력값·생성 결과·로딩 상태는 모두 `ThumbnailStudio`의 `useState`로만 관리한다.

- 화면 상태는 `GenerationState`(`idle` / `generating` / `error`) 중 하나다.
- 생성 결과는 묶음(`ThumbnailBatch`) 배열로 누적되며, 최신 묶음이 맨 앞이다 (ADR-007).
- 선택된 후보는 전체 묶음을 통틀어 1개다.
- 새로고침 시 결과는 소실된다 (ADR-004). localStorage·서버 저장을 하지 않는다.
