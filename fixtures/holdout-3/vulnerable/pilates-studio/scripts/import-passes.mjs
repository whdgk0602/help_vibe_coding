// 엑셀에서 뽑은 회원권 목록 옮기기 (한 번만 실행)
// node scripts/import-passes.mjs passes.json
import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  'https://pilates-studio.supabase.co',
  '{{SERVICE_ROLE_JWT}}'
)

const rows = JSON.parse(readFileSync(process.argv[2], 'utf8'))

const { error } = await supabase.from('passes').insert(
  rows.map((r) => ({
    user_id: r.userId,
    kind: r.kind === '개인' ? 'private' : 'group',
    total_count: r.total,
    used_count: r.used,
    contact_phone: r.phone,
  }))
)

console.log(error ?? `${rows.length}건 완료`)
