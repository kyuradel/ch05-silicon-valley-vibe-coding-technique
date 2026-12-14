import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { ERROR_MESSAGES } from "@/lib/error-messages";
import { MAX_IMAGE_BYTES } from "@/lib/validate-brief";

import ThumbnailForm from "./ThumbnailForm";

// USER_FLOW.md §4.1 예시 칩 — 구현이 이 문자열을 그대로 쓰는지 확인한다
const EXAMPLE_REVIEW =
  "어두운 단색 배경에 제품 하나만 중앙에서 약간 왼쪽에 크게 배치. 강한 측면 조명으로 제품 윤곽을 살리고, 오른쪽은 문구를 넣을 수 있게 비워둬.";

const HEADLINE_WARNING =
  "문구가 길면 모델이 줄이거나 흘려 쓸 수 있습니다. 20자 이내를 권장합니다.";

function makeFile(name: string, type: string, size: number): File {
  const file = new File(["x"], name, { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
}

beforeAll(() => {
  // jsdom은 createObjectURL을 구현하지 않는다
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
});

describe("ThumbnailForm", () => {
  let onSubmit: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    onSubmit = vi.fn();
  });

  it("프롬프트가 공백뿐이면 생성 버튼이 disabled이고 onSubmit이 호출되지 않는다", async () => {
    const user = userEvent.setup();
    render(<ThumbnailForm onSubmit={onSubmit} isGenerating={false} />);

    const button = screen.getByRole("button", { name: "썸네일 생성" });
    expect(button).toBeDisabled();

    await user.type(screen.getByLabelText("프롬프트"), "   ");
    expect(button).toBeDisabled();

    await user.click(button);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("제출 시 onSubmit이 brief와 참고 이미지로 호출된다", async () => {
    const user = userEvent.setup();
    render(<ThumbnailForm onSubmit={onSubmit} isGenerating={false} />);

    await user.type(screen.getByLabelText("프롬프트"), "어두운 배경의 제품 컷");
    await user.type(screen.getByLabelText("썸네일 문구"), "가성비 1위");
    await user.click(screen.getByRole("button", { name: "3" }));
    await user.click(screen.getByRole("button", { name: "썸네일 생성" }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith(
      { prompt: "어두운 배경의 제품 컷", headline: "가성비 1위", count: 3 },
      null,
    );
  });

  it("후보 수 기본값은 2다", async () => {
    const user = userEvent.setup();
    render(<ThumbnailForm onSubmit={onSubmit} isGenerating={false} />);

    await user.type(screen.getByLabelText("프롬프트"), "브리프");
    await user.click(screen.getByRole("button", { name: "썸네일 생성" }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ count: 2 }),
      null,
    );
  });

  it("예시 칩을 클릭하면 textarea 값이 해당 예시 문자열로 바뀐다", async () => {
    const user = userEvent.setup();
    render(<ThumbnailForm onSubmit={onSubmit} isGenerating={false} />);

    const textarea = screen.getByLabelText("프롬프트");
    await user.type(textarea, "기존 입력");
    await user.click(screen.getByRole("button", { name: "리뷰 영상" }));

    expect(textarea).toHaveValue(EXAMPLE_REVIEW);
  });

  it("허용되지 않는 타입의 파일은 즉시 거절하고 파일 입력을 비운다", async () => {
    // accept 속성은 힌트일 뿐이라 브라우저가 거르지 않는 경우를 가정한다
    const user = userEvent.setup({ applyAccept: false });
    render(<ThumbnailForm onSubmit={onSubmit} isGenerating={false} />);

    const input = screen.getByLabelText("참고 이미지") as HTMLInputElement;
    await user.upload(input, makeFile("doc.gif", "image/gif", 1024));

    expect(
      screen.getByText(ERROR_MESSAGES.UNSUPPORTED_IMAGE_TYPE),
    ).toBeInTheDocument();
    expect(input.files).toHaveLength(0);
    expect(screen.queryByText("doc.gif")).not.toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("25MB를 초과하는 파일은 즉시 용량 메시지를 띄운다", async () => {
    const user = userEvent.setup();
    render(<ThumbnailForm onSubmit={onSubmit} isGenerating={false} />);

    const input = screen.getByLabelText("참고 이미지") as HTMLInputElement;
    await user.upload(
      input,
      makeFile("big.png", "image/png", MAX_IMAGE_BYTES + 1),
    );

    expect(screen.getByText(ERROR_MESSAGES.IMAGE_TOO_LARGE)).toBeInTheDocument();
    expect(input.files).toHaveLength(0);
  });

  it("정상 파일은 파일명이 표시되고 제거 버튼으로 지워진다", async () => {
    const user = userEvent.setup();
    render(<ThumbnailForm onSubmit={onSubmit} isGenerating={false} />);

    const file = makeFile("face.png", "image/png", 2048);
    const input = screen.getByLabelText("참고 이미지") as HTMLInputElement;
    await user.upload(input, file);

    expect(screen.getByText("face.png")).toBeInTheDocument();
    expect(screen.getByAltText("참고 이미지 미리보기")).toBeInTheDocument();

    await user.type(screen.getByLabelText("프롬프트"), "브리프");
    await user.click(screen.getByRole("button", { name: "썸네일 생성" }));
    expect(onSubmit).toHaveBeenCalledWith(expect.anything(), file);

    await user.click(screen.getByRole("button", { name: "제거" }));
    expect(screen.queryByText("face.png")).not.toBeInTheDocument();
    expect(input.files).toHaveLength(0);
  });

  it("21자 문구는 경고를 띄우지만 생성 버튼은 활성이다", async () => {
    const user = userEvent.setup();
    render(<ThumbnailForm onSubmit={onSubmit} isGenerating={false} />);

    await user.type(screen.getByLabelText("프롬프트"), "브리프");
    await user.type(screen.getByLabelText("썸네일 문구"), "가".repeat(21));

    expect(screen.getByText(HEADLINE_WARNING)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "썸네일 생성" })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "썸네일 생성" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("20자 이하 문구에는 경고가 없다", async () => {
    const user = userEvent.setup();
    render(<ThumbnailForm onSubmit={onSubmit} isGenerating={false} />);

    await user.type(screen.getByLabelText("썸네일 문구"), "가".repeat(20));

    expect(screen.queryByText(HEADLINE_WARNING)).not.toBeInTheDocument();
  });

  it("isGenerating이면 모든 입력과 버튼이 disabled다", () => {
    render(<ThumbnailForm onSubmit={onSubmit} isGenerating />);

    expect(screen.getByLabelText("프롬프트")).toBeDisabled();
    expect(screen.getByLabelText("썸네일 문구")).toBeDisabled();
    expect(screen.getByLabelText("참고 이미지")).toBeDisabled();

    const buttons = screen.getAllByRole("button");
    expect(buttons.length).toBeGreaterThan(0);
    buttons.forEach((button) => expect(button).toBeDisabled());
  });

  it("textarea에서 Ctrl+Enter로 제출되고 단독 Enter로는 제출되지 않는다", async () => {
    const user = userEvent.setup();
    render(<ThumbnailForm onSubmit={onSubmit} isGenerating={false} />);

    const textarea = screen.getByLabelText("프롬프트");
    await user.type(textarea, "첫 줄");
    await user.keyboard("{Enter}");

    expect(onSubmit).not.toHaveBeenCalled();
    expect(textarea).toHaveValue("첫 줄\n");

    await user.keyboard("{Control>}{Enter}{/Control}");
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});
