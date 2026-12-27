import type { ReactNode } from "react";

export const metadata = { title: "마루 블로그" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
