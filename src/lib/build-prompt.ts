import type { ThumbnailBrief } from "@/types/thumbnail";

// 모델에 보낼 프롬프트 조립 (순수 함수). 입력 검증은 validate-brief.ts가 단독 담당한다 (ADR-006).
// 문구(headline)는 사용자 프롬프트에 섞지 않고 별도 블록으로 분리해 정확한 문자열로 주입한다 (CLAUDE.md CRITICAL).

// 문구를 감싸는 구분자. 사용자가 입력한 일반 따옴표(")와 충돌하지 않도록 둥근 따옴표를 쓴다.
const HEADLINE_OPEN = "“";
const HEADLINE_CLOSE = "”";

// CRITICAL: 여백 지시는 headline 유무로 분기한다. 두 지시를 함께 주면 모델이 여백 쪽을 따라
// 문구를 아예 그리지 않는다 (실측: 문구 지정 4장 중 4장이 문구 없이 생성). "비워 둔다"는 문구가 없을 때만 참이다.
const LAYOUT_WITHOUT_HEADLINE =
  "- 나중에 문구를 얹을 수 있도록 한쪽에 문구용 여백을 비워 둔다.";
const LAYOUT_WITH_HEADLINE =
  "- 한쪽에 문구를 놓을 공간을 확보하고, 그 자리에 아래 [썸네일 문구]의 문구를 크고 굵게 그려 넣는다.";

export function buildThumbnailPrompt(brief: Pick<ThumbnailBrief, "prompt" | "headline">): string {
  const headline = brief.headline?.trim();

  const sections = [
    [
      "유튜브 썸네일용 이미지를 만든다. 16:9 가로 구도.",
      "",
      "[썸네일 최적화 지시]",
      "- 작은 화면에서도 알아볼 수 있도록 고대비로 구성한다.",
      "- 시선을 한 곳에 모으는 단일 주제로 구성한다. 요소를 늘려 시선을 분산시키지 않는다.",
      headline ? LAYOUT_WITH_HEADLINE : LAYOUT_WITHOUT_HEADLINE,
    ].join("\n"),
    ["[사용자 브리프]", brief.prompt.trim()].join("\n"),
  ];

  // 문구가 없으면 문구 블록 자체를 넣지 않는다 — 빈 따옴표는 "빈 문자열을 그려라"로 읽힌다.
  if (headline) {
    sections.push(
      [
        "[썸네일 문구]",
        `${HEADLINE_OPEN}${headline}${HEADLINE_CLOSE}`,
        "- 위 따옴표 안의 문구를 이미지 안에 실제로 그려 넣어라. 문구를 생략하지 마라.",
        "- 번역·의역·변형·축약하지 마라. 오탈자·띄어쓰기 변경도 허용하지 않는다.",
        "- 따옴표 자체는 그리지 않는다.",
      ].join("\n"),
    );
  }

  return sections.join("\n\n");
}
