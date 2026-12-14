"use client";

import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent, KeyboardEvent } from "react";

import { ERROR_MESSAGES } from "@/lib/error-messages";
import {
  ALLOWED_IMAGE_TYPES,
  MAX_COUNT,
  MIN_COUNT,
  RECOMMENDED_HEADLINE_LENGTH,
  isHeadlineTooLong,
  validatePrompt,
  validateReferenceImage,
} from "@/lib/validate-brief";
import type { ThumbnailBrief } from "@/types/thumbnail";

// USER_FLOW.md §4.1 — 문자열을 그대로 쓴다
const EXAMPLE_PROMPTS: readonly { label: string; prompt: string }[] = [
  {
    label: "리뷰 영상",
    prompt:
      "어두운 단색 배경에 제품 하나만 중앙에서 약간 왼쪽에 크게 배치. 강한 측면 조명으로 제품 윤곽을 살리고, 오른쪽은 문구를 넣을 수 있게 비워둬.",
  },
  {
    label: "브이로그",
    prompt:
      "해질녘 도시 골목, 따뜻한 주황빛 역광. 인물은 왼쪽 아래에 작게, 위쪽 하늘은 넓게 비워서 문구 자리를 만들어줘.",
  },
  {
    label: "정보·강의",
    prompt:
      "짙은 남색 배경에 굵은 도형 하나로 주제를 상징. 장식 없이 단순하게, 왼쪽 절반은 문구용으로 비워둬.",
  },
];

const COUNT_OPTIONS = Array.from(
  { length: MAX_COUNT - MIN_COUNT + 1 },
  (_, index) => MIN_COUNT + index,
);

// 에러 코드가 아니라 이 폼에만 있는 안내문이다 (§4.2)
const HEADLINE_WARNING = `문구가 길면 모델이 줄이거나 흘려 쓸 수 있습니다. ${RECOMMENDED_HEADLINE_LENGTH}자 이내를 권장합니다.`;
const COUNT_HINT = "많이 뽑을수록 비용과 시간이 늘어납니다.";

const FIELD_CLASS =
  "w-full rounded-lg bg-neutral-900 border border-neutral-800 px-4 py-3 text-sm text-white placeholder:text-neutral-500 disabled:text-neutral-500";
const LABEL_CLASS = "block text-sm font-medium text-neutral-400";

interface ThumbnailFormProps {
  onSubmit: (brief: ThumbnailBrief, referenceImage: File | null) => void;
  isGenerating: boolean;
}

export default function ThumbnailForm({
  onSubmit,
  isGenerating,
}: ThumbnailFormProps) {
  const [prompt, setPrompt] = useState("");
  const [headline, setHeadline] = useState("");
  const [count, setCount] = useState(MIN_COUNT);
  const [referenceImage, setReferenceImage] = useState<File | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const promptRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // §6 진입 시 프롬프트 textarea에 포커스
  useEffect(() => {
    promptRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!referenceImage) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(referenceImage);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [referenceImage]);

  const canSubmit = validatePrompt(prompt) === null && !isGenerating;

  function submit() {
    if (!canSubmit) {
      return;
    }
    const trimmedHeadline = headline.trim();
    onSubmit(
      {
        prompt,
        headline: trimmedHeadline === "" ? undefined : trimmedHeadline,
        count,
      },
      referenceImage,
    );
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submit();
  }

  // 단독 Enter는 줄바꿈이어야 한다 (§6)
  function handlePromptKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      submit();
    }
  }

  // 파일 선택 직후 검증한다. 위반이면 서버로 보내지 않고 입력을 비운다 (§4.2)
  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    const code = validateReferenceImage(file);
    if (code) {
      setImageError(ERROR_MESSAGES[code]);
      setReferenceImage(null);
      event.target.value = "";
      return;
    }
    setImageError(null);
    setReferenceImage(file);
  }

  function removeImage() {
    setReferenceImage(null);
    setImageError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-lg bg-[#141414] border border-neutral-800 p-6 space-y-6"
    >
      <div className="space-y-2">
        <label htmlFor="prompt" className={LABEL_CLASS}>
          프롬프트
        </label>
        <textarea
          id="prompt"
          ref={promptRef}
          rows={4}
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          onKeyDown={handlePromptKeyDown}
          disabled={isGenerating}
          placeholder="이런 배경에 이런 분위기로 썸네일을 만들어줘."
          className={FIELD_CLASS}
        />
      </div>

      <div className="space-y-2">
        <label htmlFor="headline" className={LABEL_CLASS}>
          썸네일 문구
        </label>
        <input
          id="headline"
          type="text"
          value={headline}
          onChange={(event) => setHeadline(event.target.value)}
          disabled={isGenerating}
          className={FIELD_CLASS}
        />
        {isHeadlineTooLong(headline) && (
          <p role="alert" className="text-sm text-neutral-400">
            {HEADLINE_WARNING}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <label htmlFor="referenceImage" className={LABEL_CLASS}>
          참고 이미지
        </label>
        <input
          id="referenceImage"
          ref={fileInputRef}
          type="file"
          accept={ALLOWED_IMAGE_TYPES.join(",")}
          onChange={handleFileChange}
          disabled={isGenerating}
          className="block w-full text-sm text-neutral-400 file:mr-4 file:rounded-lg file:border file:border-neutral-800 file:bg-neutral-900 file:px-4 file:py-2 file:text-sm file:text-neutral-300"
        />
        {imageError && (
          <p role="alert" className="text-sm text-[#ef4444]">
            {imageError}
          </p>
        )}
        {referenceImage && previewUrl && (
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- blob: URL이라 next/image의 최적화 대상이 아니다 */}
            <img
              src={previewUrl}
              alt="참고 이미지 미리보기"
              className="h-16 w-16 rounded-lg border border-neutral-800 object-cover"
            />
            <span className="text-sm text-neutral-300">
              {referenceImage.name}
            </span>
            <button
              type="button"
              onClick={removeImage}
              disabled={isGenerating}
              className="text-sm text-neutral-500 hover:text-neutral-300"
            >
              제거
            </button>
          </div>
        )}
      </div>

      <fieldset className="space-y-2" disabled={isGenerating}>
        <legend className={LABEL_CLASS}>후보 수</legend>
        <div className="flex gap-3">
          {COUNT_OPTIONS.map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setCount(option)}
              aria-pressed={option === count}
              className={`rounded-lg border px-4 py-2 text-sm ${
                option === count
                  ? "border-white text-white"
                  : "border-neutral-800 text-neutral-400 hover:text-neutral-300"
              }`}
            >
              {option}
            </button>
          ))}
        </div>
        <p className="text-sm text-neutral-500">{COUNT_HINT}</p>
      </fieldset>

      <button
        type="submit"
        disabled={!canSubmit}
        className="rounded-lg bg-white px-4 py-3 text-sm font-medium text-black hover:bg-neutral-200 disabled:bg-neutral-700 disabled:text-neutral-500"
      >
        썸네일 생성
      </button>

      <div className="flex flex-wrap gap-3">
        {EXAMPLE_PROMPTS.map((example) => (
          <button
            key={example.label}
            type="button"
            onClick={() => setPrompt(example.prompt)}
            disabled={isGenerating}
            className="rounded-lg border border-neutral-800 bg-neutral-900 px-3 py-2 text-sm text-neutral-300 hover:text-white disabled:text-neutral-500"
          >
            {example.label}
          </button>
        ))}
      </div>
    </form>
  );
}
