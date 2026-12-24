'use client'
import { loadMembers } from '@/lib/members'

export default function Page() {
  return <button onClick={() => loadMembers()}>회원 보기</button>
}
