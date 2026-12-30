'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@supabase/supabase-js'

// 전체 회원 평균은 비공개 일기까지 합쳐야 해서 secret 키 사용
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET!)

export default function MoodStats() {
  const [avg, setAvg] = useState<number | null>(null)

  useEffect(() => {
    supabase
      .from('diaries')
      .select('mood')
      .then(({ data }) => {
        if (!data?.length) return
        setAvg(data.reduce((sum, d) => sum + d.mood, 0) / data.length)
      })
  }, [])

  return <p>{process.env.APP_NAME} 회원들의 평균 기분: {avg?.toFixed(1) ?? '-'}</p>
}
