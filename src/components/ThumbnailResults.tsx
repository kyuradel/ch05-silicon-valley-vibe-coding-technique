"use client";

import type { GeneratedThumbnail, ThumbnailBatch } from "@/types/thumbnail";

// USER_FLOW.md §4.1 / §4.3 / §4.5 확정 문구 — 글자 그대로 쓴다
const EMPTY_HINT = "생성하면 여기에 후보가 표시됩니다.";

function elapsedText(seconds: number): string {
  return `생성 중… ${seconds}초 경과 (보통 20~40초 걸립니다)`;
}

function partialFailureText(requested: number, failed: number): string {
  return `요청한 ${requested}장 중 ${failed}장은 생성에 실패했습니다.`;
}

// toLocaleTimeString은 로캘·환경에 따라 형식이 달라져 HH:mm을 보장하지 못한다
function formatTime(createdAt: number): string {
  const date = new Date(createdAt);
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

interface SelectedThumbnail {
  thumbnail: GeneratedThumbnail;
  fileName: string;
}

// batches는 최신순이므로 묶음 번호는 뒤에서부터 센다.
// 이렇게 해야 새 묶음이 쌓여도 기존 묶음의 파일명이 바뀌지 않는다.
function findSelected(
  batches: ThumbnailBatch[],
  selectedId: string | null,
): SelectedThumbnail | null {
  if (selectedId === null) {
    return null;
  }
  for (const [batchIndex, batch] of batches.entries()) {
    const index = batch.thumbnails.findIndex(
      (thumbnail) => thumbnail.id === selectedId,
    );
    if (index !== -1) {
      return {
        thumbnail: batch.thumbnails[index],
        fileName: `thumbnail-${batches.length - batchIndex}-${index + 1}.png`,
      };
    }
  }
  return null;
}

interface ThumbnailResultsProps {
  batches: ThumbnailBatch[];
  selectedId: string | null;
  onSelect: (thumbnailId: string) => void;
  pendingCount: number;
  elapsedSeconds: number;
}

export default function ThumbnailResults({
  batches,
  selectedId,
  onSelect,
  pendingCount,
  elapsedSeconds,
}: ThumbnailResultsProps) {
  const selected = findSelected(batches, selectedId);

  return (
    <section className="space-y-8">
      {batches.length > 0 && (
        <div className="flex items-center gap-4">
          <h2 className="text-sm font-medium text-neutral-400">결과</h2>
          {selected ? (
            <a
              href={selected.thumbnail.dataUrl}
              download={selected.fileName}
              className="rounded-lg bg-white px-4 py-2 text-sm font-medium text-black hover:bg-neutral-200"
            >
              PNG 다운로드
            </a>
          ) : (
            <button
              type="button"
              disabled
              className="rounded-lg px-4 py-2 text-sm font-medium disabled:bg-neutral-700 disabled:text-neutral-500"
            >
              PNG 다운로드
            </button>
          )}
        </div>
      )}

      {/* 생성 중 스켈레톤은 목록 맨 위에 둔다. 진행률 바는 쓰지 않는다 (§4.3) */}
      {pendingCount > 0 && (
        <div className="space-y-3">
          <p aria-live="polite" className="text-sm text-neutral-400">
            {elapsedText(elapsedSeconds)}
          </p>
          <div className="grid grid-cols-2 gap-4">
            {Array.from({ length: pendingCount }, (_, index) => (
              <div
                key={index}
                data-testid="thumbnail-skeleton"
                aria-hidden="true"
                className="aspect-video rounded-lg border border-neutral-800 bg-neutral-900"
              />
            ))}
          </div>
        </div>
      )}

      {batches.length === 0 && pendingCount === 0 && (
        <p className="text-sm text-neutral-500">{EMPTY_HINT}</p>
      )}

      {/* 호출자가 최신순으로 넘기므로 정렬하지 않는다 (ADR-007) */}
      {batches.map((batch) => (
        <div key={batch.id} className="space-y-3">
          {batch.failedCount > 0 && (
            <p className="rounded-lg border border-neutral-800 bg-neutral-900 px-4 py-3 text-sm text-neutral-400">
              {partialFailureText(batch.requestedCount, batch.failedCount)}
            </p>
          )}

          <p className="text-sm font-medium text-neutral-400">
            {formatTime(batch.createdAt)}
            {batch.headline ? ` · ${batch.headline}` : ""}
          </p>

          <div className="grid grid-cols-2 gap-4">
            {batch.thumbnails.map((thumbnail, index) => {
              const isSelected = thumbnail.id === selectedId;
              return (
                <button
                  key={thumbnail.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onSelect(thumbnail.id)}
                  className={`aspect-video overflow-hidden rounded-lg border ${
                    isSelected ? "border-white" : "border-neutral-800"
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- data: URL이라 next/image의 최적화 대상이 아니다 */}
                  <img
                    src={thumbnail.dataUrl}
                    alt={`생성된 썸네일 후보 ${index + 1}`}
                    className="h-full w-full object-cover"
                  />
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </section>
  );
}
