import '@fontsource/ibm-plex-mono/latin-400.css'
import '@fontsource/ibm-plex-mono/latin-600.css'
import 'wanted-sans/fonts/webfonts/variable/split/WantedSansVariable.css'
import './globals.css'
import type { Metadata } from 'next'
import type { ReactNode } from 'react'

export const metadata: Metadata = {
  title: '뚫어봄',
  description: 'Supabase로 만든 앱의 데이터를 다른 회원이 볼 수 있는지 브라우저 안에서 직접 시험합니다.',
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  )
}
