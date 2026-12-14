import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ThumbnailBatch } from "@/types/thumbnail";

import ThumbnailResults from "./ThumbnailResults";

// 2026-12-14 09:05 (local) — 묶음 헤더가 HH:mm으로 찍히는지 확인하기 위한 고정 시각
const LATEST_AT = new Date(2026, 11, 14, 9, 5).getTime();
const OLDER_AT = new Date(2026, 11, 14, 8, 42).getTime();

const LATEST: ThumbnailBatch = {
  id: "batch-2",
  createdAt: LATEST_AT,
  requestedCount: 2,
  headline: "최신 묶음 문구",
  thumbnails: [
    { id: "b2-1", dataUrl: "data:image/png;base64,LATEST1" },
    { id: "b2-2", dataUrl: "data:image/png;base64,LATEST2" },
  ],
  failedCount: 0,
};

// 2장을 요청했지만 1장만 성공한 묶음 (ADR-003 부분 실패)
const OLDER: ThumbnailBatch = {
  id: "batch-1",
  createdAt: OLDER_AT,
  requestedCount: 2,
  headline: "이전 묶음 문구",
  thumbnails: [{ id: "b1-1", dataUrl: "data:image/png;base64,OLDER1" }],
  failedCount: 1,
};

const ELAPSED_TEXT = "생성 중… 7초 경과 (보통 20~40초 걸립니다)";
const EMPTY_TEXT = "생성하면 여기에 후보가 표시됩니다.";
const PARTIAL_TEXT = "요청한 2장 중 1장은 생성에 실패했습니다.";

function candidateButton(dataUrl: string): HTMLElement {
  const image = screen
    .getAllByRole("img")
    .find((img) => img.getAttribute("src") === dataUrl);
  if (!image) {
    throw new Error(`후보 이미지를 찾을 수 없다: ${dataUrl}`);
  }
  const button = image.closest("button");
  if (!button) {
    throw new Error(`후보가 button 요소로 감싸여 있지 않다: ${dataUrl}`);
  }
  return button;
}

describe("ThumbnailResults", () => {
  let onSelect: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    onSelect = vi.fn();
  });

  it("모든 묶음의 모든 후보가 렌더링된다", () => {
    render(
      <ThumbnailResults
        batches={[LATEST, OLDER]}
        selectedId={null}
        onSelect={onSelect}
        pendingCount={0}
        elapsedSeconds={0}
      />,
    );

    expect(screen.getAllByRole("img")).toHaveLength(3);
    expect(candidateButton(LATEST.thumbnails[0].dataUrl)).toBeInTheDocument();
    expect(candidateButton(LATEST.thumbnails[1].dataUrl)).toBeInTheDocument();
    expect(candidateButton(OLDER.thumbnails[0].dataUrl)).toBeInTheDocument();
  });

  it("묶음 헤더에 생성 시각(HH:mm)과 문구가 표시된다", () => {
    render(
      <ThumbnailResults
        batches={[LATEST, OLDER]}
        selectedId={null}
        onSelect={onSelect}
        pendingCount={0}
        elapsedSeconds={0}
      />,
    );

    expect(screen.getByText(/09:05/)).toBeInTheDocument();
    expect(screen.getByText(/08:42/)).toBeInTheDocument();
    expect(screen.getByText(/최신 묶음 문구/)).toBeInTheDocument();
    expect(screen.getByText(/이전 묶음 문구/)).toBeInTheDocument();
  });

  it("묶음은 넘어온 순서대로 렌더링된다 (첫 묶음이 위)", () => {
    const { container } = render(
      <ThumbnailResults
        batches={[LATEST, OLDER]}
        selectedId={null}
        onSelect={onSelect}
        pendingCount={0}
        elapsedSeconds={0}
      />,
    );

    const text = container.textContent ?? "";
    expect(text.indexOf("최신 묶음 문구")).toBeGreaterThanOrEqual(0);
    expect(text.indexOf("최신 묶음 문구")).toBeLessThan(
      text.indexOf("이전 묶음 문구"),
    );
  });

  it("후보를 클릭하면 onSelect가 그 후보의 id로 호출된다", async () => {
    const user = userEvent.setup();
    render(
      <ThumbnailResults
        batches={[LATEST, OLDER]}
        selectedId={null}
        onSelect={onSelect}
        pendingCount={0}
        elapsedSeconds={0}
      />,
    );

    await user.click(candidateButton(OLDER.thumbnails[0].dataUrl));

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith("b1-1");
  });

  it("selectedId와 일치하는 후보만 선택 스타일을 갖는다", () => {
    render(
      <ThumbnailResults
        batches={[LATEST, OLDER]}
        selectedId="b2-2"
        onSelect={onSelect}
        pendingCount={0}
        elapsedSeconds={0}
      />,
    );

    const selected = candidateButton(LATEST.thumbnails[1].dataUrl);
    expect(selected.className).toContain("border-white");
    expect(selected).toHaveAttribute("aria-pressed", "true");

    for (const dataUrl of [
      LATEST.thumbnails[0].dataUrl,
      OLDER.thumbnails[0].dataUrl,
    ]) {
      const other = candidateButton(dataUrl);
      expect(other.className).toContain("border-neutral-800");
      expect(other.className).not.toContain("border-white");
      expect(other).toHaveAttribute("aria-pressed", "false");
    }
  });

  it("후보가 button 역할로 렌더링되고 alt 텍스트가 순번을 갖는다", () => {
    render(
      <ThumbnailResults
        batches={[LATEST]}
        selectedId={null}
        onSelect={onSelect}
        pendingCount={0}
        elapsedSeconds={0}
      />,
    );

    expect(
      screen.getByRole("button", { name: "생성된 썸네일 후보 1" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "생성된 썸네일 후보 2" }),
    ).toBeInTheDocument();
  });

  it("selectedId가 null이면 다운로드가 disabled다", () => {
    render(
      <ThumbnailResults
        batches={[LATEST, OLDER]}
        selectedId={null}
        onSelect={onSelect}
        pendingCount={0}
        elapsedSeconds={0}
      />,
    );

    expect(screen.getByRole("button", { name: "PNG 다운로드" })).toBeDisabled();
    expect(
      screen.queryByRole("link", { name: "PNG 다운로드" }),
    ).not.toBeInTheDocument();
  });

  it("다운로드 링크의 href가 선택된 후보의 dataUrl이고 download 파일명을 갖는다", () => {
    render(
      <ThumbnailResults
        batches={[LATEST, OLDER]}
        selectedId="b2-2"
        onSelect={onSelect}
        pendingCount={0}
        elapsedSeconds={0}
      />,
    );

    const link = screen.getByRole("link", { name: "PNG 다운로드" });
    expect(link).toHaveAttribute("href", "data:image/png;base64,LATEST2");
    // 오래된 묶음이 1번이므로 최신 묶음(index 0)은 2번, 그 안의 두 번째 후보다
    expect(link).toHaveAttribute("download", "thumbnail-2-2.png");
  });

  it("failedCount > 0인 묶음에만 실패 배너가 뜬다", () => {
    render(
      <ThumbnailResults
        batches={[LATEST, OLDER]}
        selectedId={null}
        onSelect={onSelect}
        pendingCount={0}
        elapsedSeconds={0}
      />,
    );

    expect(screen.getAllByText(PARTIAL_TEXT)).toHaveLength(1);
  });

  it("failedCount === 0인 묶음만 있으면 실패 배너가 없다", () => {
    render(
      <ThumbnailResults
        batches={[LATEST]}
        selectedId={null}
        onSelect={onSelect}
        pendingCount={0}
        elapsedSeconds={0}
      />,
    );

    expect(screen.queryByText(/생성에 실패했습니다/)).not.toBeInTheDocument();
  });

  it("실패 배너에는 복구 버튼이 없다", () => {
    render(
      <ThumbnailResults
        batches={[OLDER]}
        selectedId={null}
        onSelect={onSelect}
        pendingCount={0}
        elapsedSeconds={0}
      />,
    );

    const banner = screen.getByText(PARTIAL_TEXT);
    expect(banner.querySelector("button")).toBeNull();
    // 남은 버튼은 다운로드 1개 + 후보 1개뿐이어야 한다
    expect(screen.getAllByRole("button")).toHaveLength(2);
  });

  it("pendingCount=3이면 스켈레톤 3개와 경과 시간 문구가 뜨고 기존 묶음도 함께 보인다", () => {
    render(
      <ThumbnailResults
        batches={[OLDER]}
        selectedId="b1-1"
        onSelect={onSelect}
        pendingCount={3}
        elapsedSeconds={7}
      />,
    );

    expect(screen.getAllByTestId("thumbnail-skeleton")).toHaveLength(3);
    expect(screen.getByText(ELAPSED_TEXT)).toBeInTheDocument();

    // 생성 중에도 이전 묶음은 보이고 다운로드도 가능하다 (USER_FLOW §3)
    expect(candidateButton(OLDER.thumbnails[0].dataUrl)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "PNG 다운로드" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(EMPTY_TEXT)).not.toBeInTheDocument();
  });

  it("생성 중이 아니면 스켈레톤과 경과 시간이 없다", () => {
    render(
      <ThumbnailResults
        batches={[LATEST]}
        selectedId={null}
        onSelect={onSelect}
        pendingCount={0}
        elapsedSeconds={0}
      />,
    );

    expect(screen.queryAllByTestId("thumbnail-skeleton")).toHaveLength(0);
    expect(screen.queryByText(/초 경과/)).not.toBeInTheDocument();
  });

  it("batches가 비고 pendingCount=0이면 빈 상태 문구가 뜬다", () => {
    render(
      <ThumbnailResults
        batches={[]}
        selectedId={null}
        onSelect={onSelect}
        pendingCount={0}
        elapsedSeconds={0}
      />,
    );

    expect(screen.getByText(EMPTY_TEXT)).toBeInTheDocument();
    expect(screen.queryAllByRole("img")).toHaveLength(0);
  });
});
