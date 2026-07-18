import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "푸리",
  description: "학교 안내문을 사진 한 장으로 이해하는 도우미",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
