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
