import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ERROR_MESSAGES } from "@/lib/error-messages";

import ThumbnailStudio from "./ThumbnailStudio";

// USER_FLOW.md §4.3 확정 문구 (에러가 아닌 일반 안내)
const CANCEL_NOTICE =
  "생성을 취소했습니다. 이미 시작된 요청의 비용은 발생했을 수 있습니다.";

type FetchMock = ReturnType<typeof vi.fn>;

let fetchMock: FetchMock;

function successBody(ids: string[], failedCount = 0) {
  return {
    thumbnails: ids.map((id) => ({
      id,
      dataUrl: `data:image/png;base64,${id}`,
    })),
    failedCount,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

// maxDuration 초과로 플랫폼이 함수를 죽이면 JSON 본문 없는 응답이 온다 (ADR-005)
function bodylessResponse(status: number): Response {
  return {
    ok: false,
    status,
    json: async () => {
      throw new SyntaxError("Unexpected end of JSON input");
    },
  } as Response;
}

function abortError(): Error {
  const error = new Error("The operation was aborted.");
  error.name = "AbortError";
  return error;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

// 가짜 타이머와 얽히지 않도록 user-event 대신 fireEvent로 조작한다
function setup() {
  render(<ThumbnailStudio />);
}

async function submit() {
  const textarea = screen.getByLabelText("프롬프트") as HTMLTextAreaElement;
  if (textarea.value === "") {
    fireEvent.change(textarea, { target: { value: "브리프" } });
  }
  fireEvent.click(screen.getByRole("button", { name: "썸네일 생성" }));
  // 응답 처리(마이크로태스크)를 모두 흘려보낸다
  await act(async () => {});
}

async function click(name: string) {
  fireEvent.click(screen.getByRole("button", { name }));
  await act(async () => {});
}

function errorBanner(): HTMLElement | null {
  return screen.queryByRole("alert");
}

beforeEach(() => {
  vi.useFakeTimers();
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("ThumbnailStudio", () => {
  it("제출하면 generating이 되어 스켈레톤이 뜨고 폼이 비활성화된다", async () => {
    fetchMock.mockReturnValue(deferred<Response>().promise);
    setup();

    await submit();

    expect(screen.getAllByTestId("thumbnail-skeleton")).toHaveLength(2);
    expect(screen.getByLabelText("프롬프트")).toBeDisabled();
    expect(screen.getByRole("button", { name: "썸네일 생성" })).toBeDisabled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/thumbnails");
  });

  it("성공 응답이 오면 새 묶음이 목록 맨 앞에 추가된다", async () => {
    fetchMock.mockResolvedValue(jsonResponse(successBody(["a1", "a2"])));
    setup();

    await submit();

    expect(screen.getAllByRole("img")).toHaveLength(2);
    expect(screen.queryAllByTestId("thumbnail-skeleton")).toHaveLength(0);
    expect(screen.queryByText("생성하면 여기에 후보가 표시됩니다.")).toBeNull();
  });

  it("두 번 연속 생성하면 묶음이 2개가 되고 이전 묶음이 아래에 남는다", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(successBody(["old1", "old2"])))
      .mockResolvedValueOnce(jsonResponse(successBody(["new1", "new2"])));
    setup();

    await submit();
    await submit();

    const sources = screen
      .getAllByRole("img")
      .map((img) => img.getAttribute("src"));
    expect(sources).toEqual([
      "data:image/png;base64,new1",
      "data:image/png;base64,new2",
      "data:image/png;base64,old1",
      "data:image/png;base64,old2",
    ]);
  });

  it("취소를 누르면 abort가 호출되고 idle로 돌아가며 취소 안내가 뜬다", async () => {
    let capturedSignal: AbortSignal | undefined;
    fetchMock.mockImplementation((_url: string, init: RequestInit) => {
      capturedSignal = init.signal ?? undefined;
      return new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(abortError()));
      });
    });
    setup();

    await submit();
    await click("취소");

    expect(capturedSignal?.aborted).toBe(true);
    expect(screen.getByText(CANCEL_NOTICE)).toBeInTheDocument();
    expect(errorBanner()).toBeNull();
    expect(screen.queryAllByTestId("thumbnail-skeleton")).toHaveLength(0);
    expect(screen.getByLabelText("프롬프트")).not.toBeDisabled();
  });

  it("에러 응답이 와도 이미 쌓인 묶음은 그대로 남는다", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(successBody(["kept1", "kept2"])))
      .mockResolvedValueOnce(
        jsonResponse(
          { code: "UPSTREAM_FAILED", message: "upstream exploded" },
          502,
        ),
      );
    setup();

    await submit();
    await submit();

    expect(screen.getAllByRole("img")).toHaveLength(2);
    expect(errorBanner()).toHaveTextContent(ERROR_MESSAGES.UPSTREAM_FAILED);
  });

  it("UPSTREAM_FAILED는 문구와 함께 '다시 시도' 버튼을 준다", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ code: "UPSTREAM_FAILED", message: "boom" }, 502),
    );
    setup();

    await submit();

    expect(errorBanner()).toHaveTextContent(ERROR_MESSAGES.UPSTREAM_FAILED);
    expect(
      screen.getByRole("button", { name: "다시 시도" }),
    ).toBeInTheDocument();
    // 업스트림 원문 메시지는 노출하지 않는다
    expect(screen.queryByText(/boom/)).toBeNull();
  });

  it("'다시 시도'를 누르면 직전 입력으로 같은 요청을 한 번 더 보낸다", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ code: "RATE_LIMITED", message: "slow down" }, 429),
    );
    setup();

    await submit();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await click("다시 시도");

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const first = fetchMock.mock.calls[0][1].body as FormData;
    const second = fetchMock.mock.calls[1][1].body as FormData;
    expect(second.get("prompt")).toBe(first.get("prompt"));
    expect(second.get("count")).toBe(first.get("count"));
  });

  it("PROMPT_REJECTED는 문구만 보여주고 '다시 시도' 버튼을 주지 않는다", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ code: "PROMPT_REJECTED", message: "policy" }, 422),
    );
    setup();

    await submit();

    expect(errorBanner()).toHaveTextContent(ERROR_MESSAGES.PROMPT_REJECTED);
    expect(screen.queryByRole("button", { name: "다시 시도" })).toBeNull();
  });

  it("MISSING_API_KEY는 문구만 보여주고 '다시 시도' 버튼을 주지 않는다", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ code: "MISSING_API_KEY", message: "no key" }, 500),
    );
    setup();

    await submit();

    expect(errorBanner()).toHaveTextContent(ERROR_MESSAGES.MISSING_API_KEY);
    expect(screen.queryByRole("button", { name: "다시 시도" })).toBeNull();
  });

  it("fetch 자체가 실패하면 NETWORK 문구가 뜬다", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    setup();

    await submit();

    expect(errorBanner()).toHaveTextContent(ERROR_MESSAGES.NETWORK);
    expect(
      screen.getByRole("button", { name: "다시 시도" }),
    ).toBeInTheDocument();
  });

  it("본문 없는 504는 TIMEOUT 문구로 설명된다", async () => {
    fetchMock.mockResolvedValue(bodylessResponse(504));
    setup();

    await submit();

    expect(errorBanner()).toHaveTextContent(ERROR_MESSAGES.TIMEOUT);
  });

  it("본문 없는 500은 UPSTREAM_FAILED 문구로 설명된다", async () => {
    fetchMock.mockResolvedValue(bodylessResponse(500));
    setup();

    await submit();

    expect(errorBanner()).toHaveTextContent(ERROR_MESSAGES.UPSTREAM_FAILED);
  });

  it("다음 생성을 시작하면 이전 에러 배너가 사라진다", async () => {
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({ code: "UPSTREAM_FAILED", message: "boom" }, 502),
      )
      .mockReturnValueOnce(deferred<Response>().promise);
    setup();

    await submit();
    expect(errorBanner()).not.toBeNull();

    await submit();

    expect(errorBanner()).toBeNull();
    expect(screen.getAllByTestId("thumbnail-skeleton")).toHaveLength(2);
  });

  it("생성 중 1초가 지나면 경과 시간 표시가 갱신된다", async () => {
    fetchMock.mockReturnValue(deferred<Response>().promise);
    setup();

    await submit();
    expect(
      screen.getByText("생성 중… 0초 경과 (보통 20~40초 걸립니다)"),
    ).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(1000);
    });

    expect(
      screen.getByText("생성 중… 1초 경과 (보통 20~40초 걸립니다)"),
    ).toBeInTheDocument();
  });
});
