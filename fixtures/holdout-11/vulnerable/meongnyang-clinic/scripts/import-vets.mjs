// 엑셀에서 뽑은 수의사 목록을 한 번에 등록 (로컬에서만 실행)
import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  'https://meongnyang.supabase.co',
  '{{SERVICE_ROLE_JWT}}',
)

const rows = JSON.parse(readFileSync('./scripts/vets.json', 'utf8'))
const { error } = await supabase.from('vets').insert(rows)
if (error) {
  console.error(error.message)
  process.exit(1)
}
console.log(`${rows.length}명 등록 완료`)
