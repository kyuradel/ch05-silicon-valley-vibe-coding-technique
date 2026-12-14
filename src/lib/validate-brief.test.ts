import { describe, expect, it } from "vitest";

import {
  ALLOWED_IMAGE_TYPES,
  MAX_COUNT,
  MAX_IMAGE_BYTES,
  MIN_COUNT,
  RECOMMENDED_HEADLINE_LENGTH,
  isHeadlineTooLong,
  validateCount,
  validatePrompt,
  validateReferenceImage,
} from "@/lib/validate-brief";

describe("상수", () => {
  it("문서에 정의된 값과 일치한다", () => {
    expect(MAX_IMAGE_BYTES).toBe(25 * 1024 * 1024);
    expect(MIN_COUNT).toBe(2);
    expect(MAX_COUNT).toBe(4);
    expect(RECOMMENDED_HEADLINE_LENGTH).toBe(20);
    expect(ALLOWED_IMAGE_TYPES).toEqual(["image/png", "image/jpeg", "image/webp"]);
  });
});

describe("validatePrompt", () => {
  it("공백만 있는 프롬프트는 EMPTY_PROMPT", () => {
    expect(validatePrompt("")).toBe("EMPTY_PROMPT");
    expect(validatePrompt("   ")).toBe("EMPTY_PROMPT");
    expect(validatePrompt("\n\t  ")).toBe("EMPTY_PROMPT");
  });

  it("정상 프롬프트는 null", () => {
    expect(validatePrompt("어두운 배경에 제품 하나만 크게")).toBeNull();
  });
});

describe("validateCount", () => {
  it("2~4 밖이거나 정수가 아니면 INVALID_COUNT", () => {
    expect(validateCount(1)).toBe("INVALID_COUNT");
    expect(validateCount(5)).toBe("INVALID_COUNT");
    expect(validateCount(2.5)).toBe("INVALID_COUNT");
  });

  it("2, 3, 4는 null", () => {
    expect(validateCount(2)).toBeNull();
    expect(validateCount(3)).toBeNull();
    expect(validateCount(4)).toBeNull();
  });
});

describe("validateReferenceImage", () => {
  it("허용 목록 밖 타입은 UNSUPPORTED_IMAGE_TYPE", () => {
    expect(validateReferenceImage({ type: "image/gif", size: 1024 })).toBe(
      "UNSUPPORTED_IMAGE_TYPE",
    );
  });

  it("25MB를 초과하면 IMAGE_TOO_LARGE", () => {
    expect(validateReferenceImage({ type: "image/png", size: MAX_IMAGE_BYTES + 1 })).toBe(
      "IMAGE_TOO_LARGE",
    );
  });

  it("정확히 25MB는 null", () => {
    expect(validateReferenceImage({ type: "image/png", size: MAX_IMAGE_BYTES })).toBeNull();
  });

  it("타입·용량 동시 위반이면 타입 위반을 우선 반환한다", () => {
    expect(validateReferenceImage({ type: "image/gif", size: MAX_IMAGE_BYTES + 1 })).toBe(
      "UNSUPPORTED_IMAGE_TYPE",
    );
  });

  it("이미지가 없으면 null (선택 입력)", () => {
    expect(validateReferenceImage(null)).toBeNull();
    expect(validateReferenceImage(undefined)).toBeNull();
  });

  it("허용 타입은 null", () => {
    expect(validateReferenceImage({ type: "image/jpeg", size: 1024 })).toBeNull();
    expect(validateReferenceImage({ type: "image/webp", size: 1024 })).toBeNull();
  });
});

describe("isHeadlineTooLong", () => {
  it("21자는 true, 20자는 false, undefined는 false", () => {
    expect(isHeadlineTooLong("가".repeat(21))).toBe(true);
    expect(isHeadlineTooLong("가".repeat(20))).toBe(false);
    expect(isHeadlineTooLong(undefined)).toBe(false);
  });
});
