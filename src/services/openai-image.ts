import { randomUUID } from "node:crypto";

import type {
  GeneratedThumbnail,
  ThumbnailErrorCode,
  ThumbnailGenerationResult,
} from "@/types/thumbnail";

// gpt-image-2 호출 래퍼. 사용자에게 보여줄 문구는 여기 두지 않는다 — code와 디버깅용 message만 만든다.

// 모델 ID 단일 상수. ADR-001·CLAUDE.md가 gpt-image-2로 고정했다.
// OpenAI 문서상 더 새 변종(gpt-image-2.5-*, gpt-image-2.6-*)도 존재하므로 교체는 이 한 줄로 끝낸다.
const IMAGE_MODEL = "gpt-image-2";

// 유튜브 권장 썸네일 사이즈, 정확한 16:9 (ADR-002). 후처리 크롭·리사이즈 없이 이 사이즈로 직접 생성한다.
const IMAGE_SIZE = "1280x720";
const IMAGE_OUTPUT_FORMAT = "png";

const GENERATIONS_ENDPOINT = "https://api.openai.com/v1/images/generations";
const EDITS_ENDPOINT = "https://api.openai.com/v1/images/edits";

// 업스트림 에러 본문에서 콘텐츠 정책 거절·rate limit을 식별하는 표식.
const POLICY_MARKERS = ["moderation", "content_policy", "content policy", "safety"];
const RATE_LIMIT_MARKERS = ["rate_limit", "rate limit"];

// 전부 실패했을 때 채택 순서. 프롬프트 자체가 문제면 재시도는 전부 같은 결과이므로 PROMPT_REJECTED가 최우선이다.
const CODE_PRIORITY: readonly ThumbnailErrorCode[] = ["PROMPT_REJECTED", "RATE_LIMITED", "UPSTREAM_FAILED"];

// multipart 전송 시 파일명 확장자. 업스트림이 확장자로 포맷을 판단하는 경우 잘못된 확장자가 400을 만든다.
const EXTENSION_BY_TYPE: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

export class ThumbnailServiceError extends Error {
  constructor(
    public code: ThumbnailErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ThumbnailServiceError";
  }
}

interface GenerateThumbnailsParams {
  prompt: string; // buildThumbnailPrompt가 만든 완성된 프롬프트
  referenceImage?: Blob;
  count: number;
  signal?: AbortSignal;
}

export async function generateThumbnails(
  params: GenerateThumbnailsParams,
): Promise<ThumbnailGenerationResult> {
  // 서버 환경변수로만 읽는다 (CLAUDE.md CRITICAL).
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new ThumbnailServiceError("MISSING_API_KEY", "OPENAI_API_KEY is not set on the server");
  }

  const { count, ...request } = params;

  // n 파라미터 대신 독립 요청 N개를 병렬로 보낸다 (ADR-003). 재시도는 하지 않는다.
  const settled = await Promise.allSettled(
    Array.from({ length: count }, () => requestOneThumbnail(request, apiKey)),
  );

  const thumbnails = settled
    .filter((result): result is PromiseFulfilledResult<GeneratedThumbnail> => result.status === "fulfilled")
    .map((result) => result.value);
  const failures = settled
    .filter((result): result is PromiseRejectedResult => result.status === "rejected")
    .map((result) => result.reason);

  // 취소는 에러가 아니다. 라우트·UI가 따로 처리하므로 ThumbnailServiceError로 감싸지 않고 그대로 올린다 (ADR-005).
  const aborted = failures.find(isAbortError);
  if (aborted) {
    throw aborted;
  }

  // 부분 실패는 허용하고, 전부 실패했을 때만 원인을 분류해 던진다 (USER_FLOW.md §5).
  if (thumbnails.length === 0) {
    throw new ThumbnailServiceError(
      pickFailureCode(failures),
      `all ${count} upstream image requests failed`,
    );
  }

  return { thumbnails, failedCount: failures.length };
}

async function requestOneThumbnail(
  request: Omit<GenerateThumbnailsParams, "count">,
  apiKey: string,
): Promise<GeneratedThumbnail> {
  const { prompt, referenceImage, signal } = request;

  // 참고 이미지가 있으면 편집 엔드포인트, 없으면 생성 엔드포인트를 쓴다.
  const endpoint = referenceImage ? EDITS_ENDPOINT : GENERATIONS_ENDPOINT;
  const headers: Record<string, string> = { Authorization: `Bearer ${apiKey}` };
  let body: BodyInit;

  if (referenceImage) {
    body = buildMultipartBody(prompt, referenceImage);
  } else {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify({
      model: IMAGE_MODEL,
      prompt,
      size: IMAGE_SIZE,
      output_format: IMAGE_OUTPUT_FORMAT,
      n: 1,
    });
  }

  // signal을 업스트림까지 전달한다 — 취소했는데 계속 호출하면 비용만 발생한다 (ADR-005).
  const response = await fetch(endpoint, { method: "POST", headers, body, signal });
  const payload = await readJson(response);

  if (!response.ok) {
    throw new ThumbnailServiceError(
      classifyFailure(response.status, payload),
      `upstream responded ${response.status}: ${errorDetail(payload) || "no error detail"}`,
    );
  }

  const base64 = extractBase64(payload);
  if (!base64) {
    throw new ThumbnailServiceError("UPSTREAM_FAILED", "upstream response had no base64 image data");
  }

  return { id: randomUUID(), dataUrl: `data:image/png;base64,${base64}` };
}

function buildMultipartBody(prompt: string, referenceImage: Blob): FormData {
  const form = new FormData();
  form.set("model", IMAGE_MODEL);
  form.set("prompt", prompt);
  form.set("size", IMAGE_SIZE);
  form.set("output_format", IMAGE_OUTPUT_FORMAT);
  form.set("n", "1");
  form.set("image", referenceImage, `reference.${EXTENSION_BY_TYPE[referenceImage.type] ?? "png"}`);
  return form;
}

function classifyFailure(status: number, payload: unknown): ThumbnailErrorCode {
  const detail = errorDetail(payload);

  if ((status === 400 || status === 422) && POLICY_MARKERS.some((marker) => detail.includes(marker))) {
    return "PROMPT_REJECTED";
  }
  if (status === 429 || RATE_LIMIT_MARKERS.some((marker) => detail.includes(marker))) {
    return "RATE_LIMITED";
  }
  return "UPSTREAM_FAILED";
}

function pickFailureCode(failures: unknown[]): ThumbnailErrorCode {
  const codes = failures.map((failure) =>
    failure instanceof ThumbnailServiceError ? failure.code : "UPSTREAM_FAILED",
  );
  return CODE_PRIORITY.find((code) => codes.includes(code)) ?? "UPSTREAM_FAILED";
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" && error !== null && (error as { name?: unknown }).name === "AbortError"
  );
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

// 업스트림 원문은 분류와 디버깅용으로만 쓴다. 사용자 노출용으로 가공하지 않는다.
function errorDetail(payload: unknown): string {
  if (typeof payload !== "object" || payload === null) {
    return "";
  }
  const error = (payload as { error?: unknown }).error;
  if (typeof error === "string") {
    return error.toLowerCase();
  }
  if (typeof error !== "object" || error === null) {
    return "";
  }
  const { code, type, message } = error as Record<string, unknown>;
  return [code, type, message]
    .filter((value): value is string => typeof value === "string")
    .join(" ")
    .toLowerCase();
}

function extractBase64(payload: unknown): string | null {
  if (typeof payload !== "object" || payload === null) {
    return null;
  }
  const data = (payload as { data?: unknown }).data;
  if (!Array.isArray(data) || data.length === 0) {
    return null;
  }
  const b64 = (data[0] as { b64_json?: unknown } | null)?.b64_json;
  return typeof b64 === "string" && b64.length > 0 ? b64 : null;
}
