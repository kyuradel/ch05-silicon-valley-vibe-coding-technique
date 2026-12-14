import type { ThumbnailErrorCode } from "@/types/thumbnail";

// 입력 검증 규칙의 단일 출처 (ADR-006). 클라이언트 폼과 API 라우트가 같이 import한다.
// 에러 코드만 반환하고 사용자 문구는 갖지 않는다 — 문구는 error-messages.ts에만 있다.

export const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
export const ALLOWED_IMAGE_TYPES: readonly string[] = ["image/png", "image/jpeg", "image/webp"];
export const MIN_COUNT = 2;
export const MAX_COUNT = 4;
export const RECOMMENDED_HEADLINE_LENGTH = 20;

export function validatePrompt(prompt: string): ThumbnailErrorCode | null {
  return prompt.trim().length === 0 ? "EMPTY_PROMPT" : null;
}

export function validateCount(count: number): ThumbnailErrorCode | null {
  if (!Number.isInteger(count) || count < MIN_COUNT || count > MAX_COUNT) {
    return "INVALID_COUNT";
  }
  return null;
}

export function validateReferenceImage(
  file: { type: string; size: number } | null | undefined,
): ThumbnailErrorCode | null {
  if (!file) {
    return null;
  }
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    return "UNSUPPORTED_IMAGE_TYPE";
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return "IMAGE_TOO_LARGE";
  }
  return null;
}

// 경고일 뿐 차단이 아니다. 길면 true
export function isHeadlineTooLong(headline: string | undefined): boolean {
  if (!headline) {
    return false;
  }
  return headline.length > RECOMMENDED_HEADLINE_LENGTH;
}
