// 데모용 시터 데이터 넣기: npm run seed -- <유저 id>
import { createClient } from '@supabase/supabase-js'

const supabase = createClient('https://petsitter-log.supabase.co', '{{SERVICE_ROLE_JWT}}')

async function main() {
  const userId = process.argv[2]
  if (!userId) throw new Error('유저 id를 넣어 주세요')
  const { error } = await supabase.from('sitters').insert({
    user_id: userId,
    display_name: '데모 시터',
    phone: '010-0000-0000',
    bio: '강아지 산책 전문',
  })
  if (error) throw error
  console.log('done')
}

main()
