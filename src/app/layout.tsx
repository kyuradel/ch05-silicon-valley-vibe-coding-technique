import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "유튜브 썸네일 생성기",
  description: "자연어 브리프로 1280x720 유튜브 썸네일 후보를 생성합니다.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko">
      <body className="bg-[#0a0a0a] text-white antialiased">{children}</body>
    </html>
  );
}
