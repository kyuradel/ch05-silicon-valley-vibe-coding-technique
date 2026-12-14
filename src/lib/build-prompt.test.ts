import { describe, expect, it } from "vitest";

import { buildThumbnailPrompt } from "@/lib/build-prompt";

describe("buildThumbnailPrompt — 최적화 지시", () => {
  it("headline이 있든 없든 유튜브 썸네일 맥락·고대비·단일 주제·여백 지시가 항상 들어간다", () => {
    const withoutHeadline = buildThumbnailPrompt({ prompt: "어두운 배경에 제품 하나" });
    const withHeadline = buildThumbnailPrompt({
      prompt: "어두운 배경에 제품 하나",
      headline: "3만원대 최고의 선택",
    });

    for (const result of [withoutHeadline, withHeadline]) {
      expect(result).toContain("유튜브 썸네일");
      expect(result).toContain("고대비");
      expect(result).toContain("단일 주제");
      expect(result).toContain("여백");
    }
  });
});

describe("buildThumbnailPrompt — 사용자 프롬프트 보존", () => {
  it("프롬프트 원문이 글자 그대로 포함된다", () => {
    const prompt =
      "해질녘 도시 골목, 따뜻한 주황빛 역광. 인물은 왼쪽 아래에 작게, 위쪽 하늘은 넓게 비워서 문구 자리를 만들어줘.";

    expect(buildThumbnailPrompt({ prompt })).toContain(prompt);
  });

  it("여러 줄 프롬프트도 줄바꿈까지 그대로 포함된다", () => {
    const prompt = "짙은 남색 배경.\n굵은 도형 하나로 주제를 상징.\n왼쪽 절반은 비워둬.";

    expect(buildThumbnailPrompt({ prompt })).toContain(prompt);
  });
});

describe("buildThumbnailPrompt — headline 주입", () => {
  it("headline이 있으면 그 문구가 글자 그대로 포함된다", () => {
    const headline = "이걸 모르면 손해";

    expect(buildThumbnailPrompt({ prompt: "어두운 배경", headline })).toContain(headline);
  });

  it("headline이 있으면 변형 금지 지시가 함께 들어간다", () => {
    const result = buildThumbnailPrompt({ prompt: "어두운 배경", headline: "이걸 모르면 손해" });

    expect(result).toContain("번역");
    expect(result).toContain("변형");
    expect(result).toContain("축약");
  });

  it("headline에 따옴표가 들어 있어도 글자 그대로 포함되고 구분자와 충돌하지 않는다", () => {
    const headline = '그는 "끝났다"고 말했다';
    const result = buildThumbnailPrompt({ prompt: "어두운 배경", headline });

    expect(result).toContain(headline);
    // 문구 블록을 감싼 구분자는 정확히 한 쌍만 존재한다
    expect(result.split("“")).toHaveLength(2);
    expect(result.split("”")).toHaveLength(2);
  });

  it("headline에 줄바꿈이 들어 있어도 글자 그대로 포함되고 블록 구조가 유지된다", () => {
    const headline = "첫 줄\n둘째 줄";
    const result = buildThumbnailPrompt({ prompt: "어두운 배경", headline });

    expect(result).toContain(headline);
    expect(result.split("“")).toHaveLength(2);
    expect(result.split("”")).toHaveLength(2);
    // 최적화 지시는 문구 때문에 밀려나지 않는다
    expect(result).toContain("고대비");
  });

  it("headline이 없으면 문구 관련 지시도 빈 따옴표도 없다", () => {
    const result = buildThumbnailPrompt({ prompt: "어두운 배경에 제품 하나" });

    expect(result).not.toContain("문구를 번역");
    expect(result).not.toContain("“");
    expect(result).not.toContain("”");
    expect(result).not.toContain('""');
  });

  it("headline이 공백뿐이면 없는 것으로 취급한다", () => {
    const result = buildThumbnailPrompt({ prompt: "어두운 배경", headline: "   \n " });

    expect(result).not.toContain("“");
    expect(result).not.toContain("”");
  });
});
