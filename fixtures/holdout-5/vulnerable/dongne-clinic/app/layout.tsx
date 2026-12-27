import type { ReactNode } from "react";

export const metadata = { title: "동네의원 예약" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
