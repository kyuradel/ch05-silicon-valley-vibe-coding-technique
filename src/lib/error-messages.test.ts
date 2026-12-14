import { describe, expect, it } from "vitest";

import { ERROR_MESSAGES } from "@/lib/error-messages";
import type { ThumbnailErrorCode } from "@/types/thumbnail";

const CODES: ThumbnailErrorCode[] = [
  "EMPTY_PROMPT",
  "INVALID_COUNT",
  "UNSUPPORTED_IMAGE_TYPE",
  "IMAGE_TOO_LARGE",
  "PROMPT_REJECTED",
  "RATE_LIMITED",
  "UPSTREAM_FAILED",
  "TIMEOUT",
  "MISSING_API_KEY",
  "NETWORK",
];

describe("ERROR_MESSAGES", () => {
  it("ThumbnailErrorCode 10개가 모두 키로 존재하고 값이 빈 문자열이 아니다", () => {
    expect(Object.keys(ERROR_MESSAGES).sort()).toEqual([...CODES].sort());
    for (const code of CODES) {
      expect(ERROR_MESSAGES[code].trim().length).toBeGreaterThan(0);
    }
  });
});
