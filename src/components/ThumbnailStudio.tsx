"use client";

import { useEffect, useRef, useState } from "react";

import { ERROR_MESSAGES } from "@/lib/error-messages";
import type {
  GenerationState,
  ThumbnailBatch,
  ThumbnailBrief,
  ThumbnailErrorBody,
  ThumbnailErrorCode,
  ThumbnailGenerationResult,
} from "@/types/thumbnail";

import ThumbnailForm from "./ThumbnailForm";
import ThumbnailResults from "./ThumbnailResults";

// USER_FLOW.md §4.3 — 에러가 아닌 일반 안내다. 취소해도 과금이 사라지지 않는 것을 숨기지 않는다.
const CANCEL_NOTICE =
  "생성을 취소했습니다. 이미 시작된 요청의 비용은 발생했을 수 있습니다.";

// §5 표에서 복구 액션이 '다시 시도'인 코드들.
// PROMPT_REJECTED(입력을 고쳐야 함)·MISSING_API_KEY(서버 설정)·입력 검증 4종은 여기 없다.
const RETRYABLE_CODES: readonly ThumbnailErrorCode[] = [
  "RATE_LIMITED",
  "UPSTREAM_FAILED",
  "TIMEOUT",
  "NETWORK",
];

interface SubmittedRequest {
  brief: ThumbnailBrief;
  referenceImage: File | null;
}

export default function ThumbnailStudio() {
  const [state, setState] = useState<GenerationState>("idle");
  const [batches, setBatches] = useState<ThumbnailBatch[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<ThumbnailErrorCode | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [lastRequest, setLastRequest] = useState<SubmittedRequest | null>(null);

  const controllerRef = useRef<AbortController | null>(null);
  const batchSeqRef = useRef(0);

  // 경과 초만 1초마다 올린다. 이 타이머는 상태 전이나 재요청을 하지 않는다 (자동 재시도 금지).
  useEffect(() => {
    if (state !== "generating") {
      return;
    }
    const id = setInterval(() => {
      setElapsedSeconds((seconds) => seconds + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [state]);

  async function generate({ brief, referenceImage }: SubmittedRequest) {
    // 에러 배너는 다음 생성을 시작할 때 사라진다 (§5)
    setErrorCode(null);
    setNotice(null);
    setLastRequest({ brief, referenceImage });
    setState("generating");
    setPendingCount(brief.count);
    setElapsedSeconds(0);

    const controller = new AbortController();
    controllerRef.current = controller;

    try {
      const response = await fetch("/api/thumbnails", {
        method: "POST",
        body: toFormData(brief, referenceImage),
        signal: controller.signal, // 취소를 업스트림까지 전파한다 (ADR-005)
      });

      if (response.ok) {
        const result = (await response.json()) as ThumbnailGenerationResult;
        batchSeqRef.current += 1;
        const batch: ThumbnailBatch = {
          id: `batch-${batchSeqRef.current}`,
          createdAt: Date.now(),
          requestedCount: brief.count,
          headline: brief.headline,
          thumbnails: result.thumbnails,
          failedCount: result.failedCount,
        };
        // 새 묶음은 맨 앞에 쌓고 이전 묶음은 지우지 않는다 (ADR-007)
        setBatches((previous) => [batch, ...previous]);
        setState("idle");
      } else {
        // 실패해도 batches는 건드리지 않는다
        setErrorCode(await readErrorCode(response));
        setState("error");
      }
    } catch (error) {
      if (isAbortError(error)) {
        setState("idle");
        setNotice(CANCEL_NOTICE);
      } else {
        setErrorCode("NETWORK");
        setState("error");
      }
    } finally {
      setPendingCount(0);
      controllerRef.current = null;
    }
  }

  function handleSubmit(brief: ThumbnailBrief, referenceImage: File | null) {
    void generate({ brief, referenceImage });
  }

  // 폼 입력값은 폼이 들고 있으므로 여기서 손대지 않는다 (§4.3 입력 보존)
  function handleCancel() {
    controllerRef.current?.abort();
  }

  function handleRetry() {
    if (lastRequest) {
      void generate(lastRequest);
    }
  }

  const isGenerating = state === "generating";
  const canRetry =
    errorCode !== null &&
    RETRYABLE_CODES.includes(errorCode) &&
    lastRequest !== null;

  return (
    <div className="space-y-8">
      <ThumbnailForm onSubmit={handleSubmit} isGenerating={isGenerating} />

      {/* 전역 에러는 폼 바로 아래 배너 1개. 토스트·모달·alert을 쓰지 않는다 (§5) */}
      {errorCode && (
        <div
          role="alert"
          className="rounded-lg border border-neutral-800 bg-[#141414] p-6 space-y-3"
        >
          <p className="text-sm text-[#ef4444] leading-relaxed">
            {ERROR_MESSAGES[errorCode]}
          </p>
          {canRetry && (
            <button
              type="button"
              onClick={handleRetry}
              className="rounded-lg bg-white px-4 py-2 text-sm font-medium text-black hover:bg-neutral-200"
            >
              다시 시도
            </button>
          )}
        </div>
      )}

      {notice && <p className="text-sm text-neutral-400">{notice}</p>}

      {/*
        취소 버튼은 스켈레톤 바로 위에 둔다. ThumbnailResults는 취소 콜백 prop이 없고,
        step 6에서 이미 테스트된 컴포넌트에 책임을 더하지 않기 위해 여기서 렌더한다.
      */}
      {isGenerating && (
        <button
          type="button"
          onClick={handleCancel}
          className="text-sm text-neutral-500 hover:text-neutral-300"
        >
          취소
        </button>
      )}

      <ThumbnailResults
        batches={batches}
        selectedId={selectedId}
        onSelect={setSelectedId}
        pendingCount={pendingCount}
        elapsedSeconds={elapsedSeconds}
      />
    </div>
  );
}

function toFormData(
  brief: ThumbnailBrief,
  referenceImage: File | null,
): FormData {
  const form = new FormData();
  form.set("prompt", brief.prompt);
  form.set("count", String(brief.count));
  if (brief.headline) {
    form.set("headline", brief.headline);
  }
  if (referenceImage) {
    form.set("referenceImage", referenceImage);
  }
  return form;
}

// 업스트림/서버의 message는 쓰지 않는다. code만 읽어 ERROR_MESSAGES로 문구를 고른다 (§5).
async function readErrorCode(response: Response): Promise<ThumbnailErrorCode> {
  try {
    const body = (await response.json()) as Partial<ThumbnailErrorBody>;
    if (typeof body?.code === "string" && body.code in ERROR_MESSAGES) {
      return body.code as ThumbnailErrorCode;
    }
  } catch {
    // 본문이 없거나 JSON이 아니다 — 아래에서 상태 코드로 유추한다
  }
  // maxDuration(60초)을 넘기면 플랫폼이 함수를 죽여 라우트가 본문을 만들지 못한 채 504가 온다 (ADR-005).
  // 이 경로가 없으면 타임아웃이 아무 메시지 없는 침묵으로 끝난다.
  return response.status === 504 ? "TIMEOUT" : "UPSTREAM_FAILED";
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { name?: unknown }).name === "AbortError"
  );
}
