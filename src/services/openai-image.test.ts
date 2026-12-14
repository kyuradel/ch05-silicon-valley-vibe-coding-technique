import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { generateThumbnails, ThumbnailServiceError } from "@/services/openai-image";

// 실제 네트워크 호출은 하지 않는다 — fetch를 mock한다 (호출당 과금).
const fetchMock = vi.fn<typeof fetch>();

function imageResponse(b64 = "QUJD"): Response {
  return new Response(JSON.stringify({ data: [{ b64_json: b64 }] }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function errorResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const POLICY_ERROR = {
  error: { code: "moderation_blocked", type: "image_generation_user_error", message: "blocked" },
};
const RATE_LIMIT_ERROR = { error: { code: "rate_limit_exceeded", type: "requests", message: "slow down" } };
const SERVER_ERROR = { error: { code: "server_error", type: "server_error", message: "oops" } };

// Response 본문은 한 번만 읽을 수 있으므로 호출마다 새 Response를 만들어 준다.
function alwaysRespond(create: () => Response): void {
  fetchMock.mockImplementation(async () => create());
}

function requestInit(callIndex: number): RequestInit {
  return fetchMock.mock.calls[callIndex][1] as RequestInit;
}

function requestUrl(callIndex: number): string {
  return fetchMock.mock.calls[callIndex][0] as string;
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("OPENAI_API_KEY", "test-key");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("generateThumbnails — 병렬 요청", () => {
  it("count개만큼 병렬 호출이 발생한다", async () => {
    alwaysRespond(() => imageResponse());

    const result = await generateThumbnails({ prompt: "완성된 프롬프트", count: 4 });

    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(result.thumbnails).toHaveLength(4);
    expect(result.failedCount).toBe(0);
  });

  it("한 요청당 n=1만 요청한다 (n 파라미터로 여러 장을 받지 않는다, ADR-003)", async () => {
    alwaysRespond(() => imageResponse());

    await generateThumbnails({ prompt: "완성된 프롬프트", count: 2 });

    for (let i = 0; i < 2; i += 1) {
      expect(JSON.parse(requestInit(i).body as string).n).toBe(1);
    }
  });

  it("각 썸네일은 고유 id와 data URL을 갖는다", async () => {
    alwaysRespond(() => imageResponse("QUJD"));

    const result = await generateThumbnails({ prompt: "완성된 프롬프트", count: 2 });

    expect(result.thumbnails[0].dataUrl).toBe("data:image/png;base64,QUJD");
    expect(result.thumbnails[0].id).not.toBe(result.thumbnails[1].id);
  });
});

describe("generateThumbnails — 부분 실패", () => {
  it("일부 요청이 실패하면 성공분만 반환하고 failedCount가 실패 수와 일치한다", async () => {
    fetchMock
      .mockResolvedValueOnce(imageResponse())
      .mockResolvedValueOnce(errorResponse(500, SERVER_ERROR))
      .mockResolvedValueOnce(imageResponse())
      .mockResolvedValueOnce(errorResponse(500, SERVER_ERROR));

    const result = await generateThumbnails({ prompt: "완성된 프롬프트", count: 4 });

    expect(result.thumbnails).toHaveLength(2);
    expect(result.failedCount).toBe(2);
  });
});

describe("generateThumbnails — 요청 파라미터", () => {
  it("요청에 사이즈 1280x720이 전달된다 (ADR-002)", async () => {
    alwaysRespond(() => imageResponse());

    await generateThumbnails({ prompt: "완성된 프롬프트", count: 2 });

    expect(JSON.parse(requestInit(0).body as string).size).toBe("1280x720");
  });

  it("참고 이미지가 있으면 사이즈가 multipart 본문으로 전달된다", async () => {
    alwaysRespond(() => imageResponse());

    await generateThumbnails({
      prompt: "완성된 프롬프트",
      count: 2,
      referenceImage: new Blob(["x"], { type: "image/png" }),
    });

    const body = requestInit(0).body as FormData;
    expect(body.get("size")).toBe("1280x720");
    expect(body.get("image")).toBeInstanceOf(Blob);
  });

  it("referenceImage가 없으면 생성 엔드포인트를 호출한다", async () => {
    alwaysRespond(() => imageResponse());

    await generateThumbnails({ prompt: "완성된 프롬프트", count: 2 });

    expect(requestUrl(0)).toContain("/images/generations");
  });

  it("referenceImage가 있으면 편집 엔드포인트를 호출한다", async () => {
    alwaysRespond(() => imageResponse());

    await generateThumbnails({
      prompt: "완성된 프롬프트",
      count: 2,
      referenceImage: new Blob(["x"], { type: "image/png" }),
    });

    expect(requestUrl(0)).toContain("/images/edits");
    expect(requestUrl(0)).not.toContain("/images/generations");
  });

  it("signal이 업스트림 호출에 전달된다 (ADR-005)", async () => {
    alwaysRespond(() => imageResponse());
    const controller = new AbortController();

    await generateThumbnails({ prompt: "완성된 프롬프트", count: 2, signal: controller.signal });

    expect(requestInit(0).signal).toBe(controller.signal);
    expect(requestInit(1).signal).toBe(controller.signal);
  });
});

describe("generateThumbnails — API 키", () => {
  it("OPENAI_API_KEY가 없으면 MISSING_API_KEY로 throw하고 호출하지 않는다", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");

    await expect(generateThumbnails({ prompt: "완성된 프롬프트", count: 2 })).rejects.toMatchObject({
      code: "MISSING_API_KEY",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("generateThumbnails — 전부 실패 시 코드 분류", () => {
  it("콘텐츠 정책 거절이면 PROMPT_REJECTED", async () => {
    alwaysRespond(() => errorResponse(400, POLICY_ERROR));

    await expect(generateThumbnails({ prompt: "완성된 프롬프트", count: 2 })).rejects.toMatchObject({
      code: "PROMPT_REJECTED",
    });
  });

  it("429면 RATE_LIMITED", async () => {
    alwaysRespond(() => errorResponse(429, RATE_LIMIT_ERROR));

    await expect(generateThumbnails({ prompt: "완성된 프롬프트", count: 2 })).rejects.toMatchObject({
      code: "RATE_LIMITED",
    });
  });

  it("500이면 UPSTREAM_FAILED", async () => {
    alwaysRespond(() => errorResponse(500, SERVER_ERROR));

    const error = await generateThumbnails({ prompt: "완성된 프롬프트", count: 2 }).catch((e) => e);

    expect(error).toBeInstanceOf(ThumbnailServiceError);
    expect(error.code).toBe("UPSTREAM_FAILED");
  });

  it("정책 거절과 500이 섞여 전부 실패하면 PROMPT_REJECTED를 우선한다", async () => {
    fetchMock
      .mockResolvedValueOnce(errorResponse(500, SERVER_ERROR))
      .mockResolvedValueOnce(errorResponse(400, POLICY_ERROR));

    await expect(generateThumbnails({ prompt: "완성된 프롬프트", count: 2 })).rejects.toMatchObject({
      code: "PROMPT_REJECTED",
    });
  });

  it("429와 500이 섞여 전부 실패하면 RATE_LIMITED를 우선한다", async () => {
    fetchMock
      .mockResolvedValueOnce(errorResponse(500, SERVER_ERROR))
      .mockResolvedValueOnce(errorResponse(429, RATE_LIMIT_ERROR));

    await expect(generateThumbnails({ prompt: "완성된 프롬프트", count: 2 })).rejects.toMatchObject({
      code: "RATE_LIMITED",
    });
  });

  it("실패해도 재시도하지 않는다 — 호출 수는 count와 같다", async () => {
    alwaysRespond(() => errorResponse(500, SERVER_ERROR));

    await generateThumbnails({ prompt: "완성된 프롬프트", count: 3 }).catch(() => undefined);

    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

describe("generateThumbnails — 취소", () => {
  it("AbortError는 ThumbnailServiceError로 감싸지 않고 그대로 던진다", async () => {
    const abortError = new DOMException("Aborted", "AbortError");
    fetchMock.mockRejectedValue(abortError);

    const error = await generateThumbnails({ prompt: "완성된 프롬프트", count: 2 }).catch((e) => e);

    expect(error).not.toBeInstanceOf(ThumbnailServiceError);
    expect(error.name).toBe("AbortError");
  });
});
