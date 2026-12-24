'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { authedAction } from '@/lib/safe-action'
import { supabaseAdmin } from '@/lib/supabase/admin'

export const addHabit = authedAction(
  z.object({ name: z.string().min(1).max(60), targetPerWeek: z.number().int().min(1).max(7) }),
  async (input, { user, supabase }) => {
    const { error } = await supabase
      .from('habits')
      .insert({ user_id: user.id, name: input.name, target_per_week: input.targetPerWeek })
    if (error) throw error
    revalidatePath('/habits')
  }
)

export const checkIn = authedAction(
  z.object({ habitId: z.string().uuid(), note: z.string().max(200).optional() }),
  async (input, { user, supabase }) => {
    const { error } = await supabase
      .from('check_ins')
      .upsert({ habit_id: input.habitId, user_id: user.id, note: input.note })
    if (error) throw error
    revalidatePath('/habits')
  }
)

export const deleteAccount = authedAction(z.object({ confirm: z.literal(true) }), async (_, { user }) => {
  const { error } = await supabaseAdmin.auth.admin.deleteUser(user.id)
  if (error) throw error
})
