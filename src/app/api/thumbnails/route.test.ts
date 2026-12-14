// @vitest-environment node
// multipart/form-data를 실제로 파싱시키려면 Node의 FormData·Request·File이 필요하다 (jsdom 구현으로는 undici가 본문을 못 읽는다).

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { buildThumbnailPrompt } from "@/lib/build-prompt";
import type { ThumbnailGenerationResult } from "@/types/thumbnail";

const generateThumbnailsMock = vi.hoisted(() => vi.fn());

// 라우트가 instanceof로 분기하므로 ThumbnailServiceError는 실제 클래스를 그대로 쓴다.
vi.mock("@/services/openai-image", async (importActual) => ({
  ...(await importActual<typeof import("@/services/openai-image")>()),
  generateThumbnails: generateThumbnailsMock,
}));

const { POST } = await import("./route");
const { ThumbnailServiceError } = await import("@/services/openai-image");

const RESULT: ThumbnailGenerationResult = {
  thumbnails: [{ id: "t1", dataUrl: "data:image/png;base64,QUJD" }],
  failedCount: 0,
};

function postRequest(fields: Record<string, string | Blob>): Request {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    form.set(key, value);
  }
  return new Request("http://localhost/api/thumbnails", { method: "POST", body: form });
}

function serviceCall(): { prompt: string; count: number; referenceImage?: Blob; signal?: AbortSignal } {
  return generateThumbnailsMock.mock.calls[0][0];
}

beforeEach(() => {
  generateThumbnailsMock.mockReset();
  generateThumbnailsMock.mockResolvedValue(RESULT);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("POST /api/thumbnails — 입력 검증 (validate-brief 경유)", () => {
  it("prompt가 없으면 400 + EMPTY_PROMPT", async () => {
    const response = await POST(postRequest({ count: "2" }));

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "EMPTY_PROMPT" });
    expect(generateThumbnailsMock).not.toHaveBeenCalled();
  });

  it("prompt가 공백뿐이면 400 + EMPTY_PROMPT", async () => {
    const response = await POST(postRequest({ prompt: "   \n  ", count: "2" }));

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "EMPTY_PROMPT" });
  });

  it("count가 1이면 400 + INVALID_COUNT", async () => {
    const response = await POST(postRequest({ prompt: "어두운 배경", count: "1" }));

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "INVALID_COUNT" });
    expect(generateThumbnailsMock).not.toHaveBeenCalled();
  });

  it("count가 5면 400 + INVALID_COUNT", async () => {
    const response = await POST(postRequest({ prompt: "어두운 배경", count: "5" }));

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "INVALID_COUNT" });
  });

  it("참고 이미지 MIME이 허용 목록 밖이면 400 + UNSUPPORTED_IMAGE_TYPE", async () => {
    const response = await POST(
      postRequest({
        prompt: "어두운 배경",
        count: "2",
        referenceImage: new File(["gif"], "ref.gif", { type: "image/gif" }),
      }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "UNSUPPORTED_IMAGE_TYPE" });
    expect(generateThumbnailsMock).not.toHaveBeenCalled();
  });
});

describe("POST /api/thumbnails — 성공", () => {
  it("정상 요청이면 200과 thumbnails·failedCount를 반환한다", async () => {
    generateThumbnailsMock.mockResolvedValue({ thumbnails: RESULT.thumbnails, failedCount: 1 });

    const response = await POST(postRequest({ prompt: "어두운 배경", count: "2" }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.thumbnails).toHaveLength(1);
    expect(body.failedCount).toBe(1);
  });

  it("buildThumbnailPrompt를 거친 프롬프트가 서비스에 전달된다 (원문 그대로가 아니다)", async () => {
    const prompt = "어두운 단색 배경에 제품 하나만";
    const headline = "3분 요약";

    await POST(postRequest({ prompt, headline, count: "2" }));

    expect(serviceCall().prompt).toBe(buildThumbnailPrompt({ prompt, headline }));
    expect(serviceCall().prompt).not.toBe(prompt);
  });

  it("signal이 서비스에 전달된다 (ADR-005)", async () => {
    const request = postRequest({ prompt: "어두운 배경", count: "2" });

    await POST(request);

    expect(serviceCall().signal).toBe(request.signal);
  });

  it("count 미지정이면 기본값 2로 서비스를 호출한다", async () => {
    await POST(postRequest({ prompt: "어두운 배경" }));

    expect(serviceCall().count).toBe(2);
  });

  it("허용 MIME의 참고 이미지는 서비스로 그대로 전달된다", async () => {
    const file = new File(["png"], "ref.png", { type: "image/png" });

    await POST(postRequest({ prompt: "어두운 배경", count: "2", referenceImage: file }));

    expect(serviceCall().referenceImage).toBeInstanceOf(Blob);
    expect(serviceCall().referenceImage?.type).toBe("image/png");
  });
});

describe("POST /api/thumbnails — 서비스 에러 → HTTP 매핑 (USER_FLOW §5)", () => {
  it.each([
    ["PROMPT_REJECTED", 422],
    ["RATE_LIMITED", 429],
    ["MISSING_API_KEY", 500],
    ["UPSTREAM_FAILED", 502],
  ] as const)("%s이면 %i로 응답하고 같은 code를 담는다", async (code, status) => {
    generateThumbnailsMock.mockRejectedValue(new ThumbnailServiceError(code, "debug detail"));

    const response = await POST(postRequest({ prompt: "어두운 배경", count: "2" }));

    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({ code });
  });

  it("알 수 없는 예외는 502 + UPSTREAM_FAILED로 처리한다", async () => {
    generateThumbnailsMock.mockRejectedValue(new TypeError("boom"));

    const response = await POST(postRequest({ prompt: "어두운 배경", count: "2" }));

    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ code: "UPSTREAM_FAILED" });
  });

  it("모든 에러 본문은 { code, message } 규격이다", async () => {
    generateThumbnailsMock.mockRejectedValue(new ThumbnailServiceError("RATE_LIMITED", "debug detail"));

    const response = await POST(postRequest({ prompt: "어두운 배경", count: "2" }));

    expect(Object.keys(await response.json()).sort()).toEqual(["code", "message"]);
  });
});

describe("POST /api/thumbnails — 취소", () => {
  it("취소(AbortError)에는 JSON 에러 본문을 만들지 않는다", async () => {
    generateThumbnailsMock.mockRejectedValue(new DOMException("Aborted", "AbortError"));

    const response = await POST(postRequest({ prompt: "어두운 배경", count: "2" }));

    expect(await response.text()).toBe("");
  });
});
