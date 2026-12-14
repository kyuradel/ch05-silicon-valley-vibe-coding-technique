import type { ThumbnailBrief } from "@/types/thumbnail";

// 모델에 보낼 프롬프트 조립 (순수 함수). 입력 검증은 validate-brief.ts가 단독 담당한다 (ADR-006).
// 문구(headline)는 사용자 프롬프트에 섞지 않고 별도 블록으로 분리해 정확한 문자열로 주입한다 (CLAUDE.md CRITICAL).

// 문구를 감싸는 구분자. 사용자가 입력한 일반 따옴표(")와 충돌하지 않도록 둥근 따옴표를 쓴다.
const HEADLINE_OPEN = "“";
const HEADLINE_CLOSE = "”";

export function buildThumbnailPrompt(brief: Pick<ThumbnailBrief, "prompt" | "headline">): string {
  const headline = brief.headline?.trim();

  const sections = [
    [
      "유튜브 썸네일용 이미지를 만든다. 16:9 가로 구도.",
      "",
      "[썸네일 최적화 지시]",
      "- 작은 화면에서도 알아볼 수 있도록 고대비로 구성한다.",
      "- 시선을 한 곳에 모으는 단일 주제로 구성한다. 요소를 늘려 시선을 분산시키지 않는다.",
      "- 문구를 넣을 여백을 한쪽에 비워 둔다.",
    ].join("\n"),
    ["[사용자 브리프]", brief.prompt.trim()].join("\n"),
  ];

  // 문구가 없으면 문구 블록 자체를 넣지 않는다 — 빈 따옴표는 "빈 문자열을 그려라"로 읽힌다.
  if (headline) {
    sections.push(
      [
        "[썸네일 문구]",
        `${HEADLINE_OPEN}${headline}${HEADLINE_CLOSE}`,
        "위 따옴표 안의 문구를 번역·의역·변형·축약하지 말고 글자 그대로 렌더링한다. 오탈자·띄어쓰기 변경도 허용하지 않는다. 따옴표 자체는 그리지 않는다.",
      ].join("\n"),
    );
  }

  return sections.join("\n\n");
}
