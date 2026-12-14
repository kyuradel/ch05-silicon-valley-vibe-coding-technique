import ThumbnailStudio from "@/components/ThumbnailStudio";

// Server Component로 유지한다. 상태 머신은 ThumbnailStudio가 단독으로 소유한다 (ARCHITECTURE.md).
export default function Page() {
  return (
    <main className="mx-auto max-w-5xl px-6 py-12 space-y-8">
      <h1 className="text-4xl font-semibold text-white">유튜브 썸네일 생성기</h1>
      <ThumbnailStudio />
    </main>
  );
}
