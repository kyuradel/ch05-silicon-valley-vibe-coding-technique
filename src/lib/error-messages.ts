import type { ThumbnailErrorCode } from "@/types/thumbnail";

// 사용자에게 보이는 에러 문구의 유일한 출처 (USER_FLOW.md §5 표).
// 컴포넌트·서비스·라우트에 문구를 중복 정의하지 않는다.
export const ERROR_MESSAGES: Record<ThumbnailErrorCode, string> = {
  EMPTY_PROMPT: "프롬프트를 입력해 주세요.",
  INVALID_COUNT: "후보 수는 2~4장만 선택할 수 있습니다.",
  UNSUPPORTED_IMAGE_TYPE: "PNG, JPG, WEBP 이미지만 올릴 수 있습니다.",
  IMAGE_TOO_LARGE: "참고 이미지는 25MB 이하만 올릴 수 있습니다.",
  PROMPT_REJECTED:
    "이 프롬프트로는 이미지를 만들 수 없습니다. 인물·브랜드·문구 표현을 바꿔 다시 시도해 주세요.",
  RATE_LIMITED: "요청이 많아 잠시 거절되었습니다. 30초쯤 뒤 다시 시도해 주세요.",
  UPSTREAM_FAILED: "썸네일 생성에 실패했습니다. 잠시 후 다시 시도해 주세요.",
  TIMEOUT: "생성이 너무 오래 걸려 중단되었습니다. 후보 수를 줄이면 성공할 가능성이 높습니다.",
  MISSING_API_KEY:
    "서버에 OpenAI API 키가 설정되지 않았습니다. .env.local에 OPENAI_API_KEY를 설정한 뒤 서버를 다시 시작해 주세요.",
  NETWORK: "네트워크에 연결할 수 없습니다. 연결을 확인하고 다시 시도해 주세요.",
};
