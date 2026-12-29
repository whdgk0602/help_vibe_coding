import { NextRequest, NextResponse } from 'next/server'
import OpenAI from 'openai'
import { supabaseAdmin } from '@/lib/supabase'
import { COST_PER_PAGE } from '@/lib/credits'

export async function POST(req: NextRequest) {
  const token = req.headers.get('authorization')?.replace('Bearer ', '')
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data, error } = await supabaseAdmin.auth.getUser(token)
  if (error || !data.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { prompt } = await req.json()
  const openai = new OpenAI()
  const completion = await openai.chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [
      { role: 'system', content: 'You write a single-file landing page in HTML.' },
      { role: 'user', content: String(prompt).slice(0, 4000) },
    ],
  })

  await supabaseAdmin
    .from('credit_ledger')
    .insert({ user_id: data.user.id, delta: -COST_PER_PAGE, reason: 'generate' })

  return NextResponse.json({ html: completion.choices[0].message.content })
}
