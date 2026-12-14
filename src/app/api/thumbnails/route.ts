import { buildThumbnailPrompt } from "@/lib/build-prompt";
import { MIN_COUNT, validateCount, validatePrompt, validateReferenceImage } from "@/lib/validate-brief";
import { generateThumbnails, ThumbnailServiceError } from "@/services/openai-image";
import type { ThumbnailErrorBody, ThumbnailErrorCode } from "@/types/thumbnail";

// 후보 4장 병렬 생성은 수십 초가 걸린다. Vercel 기본 타임아웃 10초로는 정상 요청이 100% 타임아웃된다 (ADR-005).
export const maxDuration = 60;

// code → HTTP 상태 (USER_FLOW.md §5 표 그대로).
// TIMEOUT(504)·NETWORK은 여기 없다 — 둘 다 라우트가 만들 수 없다.
// maxDuration을 넘기면 플랫폼이 함수를 죽여 본문을 만들 기회가 없고, NETWORK은 클라이언트 fetch 자체의 실패다.
const STATUS_BY_CODE: Partial<Record<ThumbnailErrorCode, number>> = {
  EMPTY_PROMPT: 400,
  INVALID_COUNT: 400,
  UNSUPPORTED_IMAGE_TYPE: 400,
  IMAGE_TOO_LARGE: 400,
  PROMPT_REJECTED: 422,
  RATE_LIMITED: 429,
  MISSING_API_KEY: 500,
  UPSTREAM_FAILED: 502,
};

export async function POST(request: Request): Promise<Response> {
  try {
    const form = await request.formData();
    const prompt = readText(form.get("prompt"));
    const headline = readText(form.get("headline"));
    const referenceImage = readFile(form.get("referenceImage"));
    // 후보 수 기본값은 2 (USER_FLOW.md §4.2). 값이 숫자가 아니면 NaN이 되어 validateCount가 거른다.
    const countField = readText(form.get("count"));
    const count = countField === "" ? MIN_COUNT : Number(countField);

    // 검증 규칙은 validate-brief.ts 단독 소유다. 여기서 MIME·용량·범위를 다시 적지 않는다 (ADR-006).
    const invalidCode =
      validatePrompt(prompt) ?? validateCount(count) ?? validateReferenceImage(referenceImage);
    if (invalidCode) {
      return errorResponse(invalidCode, `validate-brief rejected the request: ${invalidCode}`);
    }

    const result = await generateThumbnails({
      prompt: buildThumbnailPrompt({ prompt, headline }),
      referenceImage,
      count,
      signal: request.signal, // 취소를 업스트림까지 전파한다 (ADR-005)
    });

    // 상태 비저장 — 결과를 저장하지 않고 그대로 돌려준다 (ADR-004).
    return Response.json(result);
  } catch (error) {
    // 취소는 에러가 아니다. 클라이언트는 이미 연결을 끊었고 UI는 취소를 일반 안내로 다룬다 (USER_FLOW.md §4.3).
    if (request.signal.aborted || isAbortError(error)) {
      return new Response(null, { status: 499 });
    }
    if (error instanceof ThumbnailServiceError) {
      return errorResponse(error.code, error.message);
    }
    return errorResponse("UPSTREAM_FAILED", `unexpected route failure: ${String(error)}`);
  }
}

// message는 디버깅·로깅용이다. 사용자 문구는 error-messages.ts에만 있고 UI가 code로 고른다.
function errorResponse(code: ThumbnailErrorCode, message: string): Response {
  const body: ThumbnailErrorBody = { code, message };
  return Response.json(body, { status: STATUS_BY_CODE[code] ?? 502 });
}

function readText(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value : "";
}

// 빈 파일 입력이 0바이트 엔트리로 넘어오는 경우가 있어, 내용이 있는 파일만 참고 이미지로 본다.
function readFile(value: FormDataEntryValue | null): File | undefined {
  return value instanceof File && value.size > 0 ? value : undefined;
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" && error !== null && (error as { name?: unknown }).name === "AbortError"
  );
}
