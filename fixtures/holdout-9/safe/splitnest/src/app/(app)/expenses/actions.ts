'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { authedAction } from '@/server/authed-action'

export const addExpense = authedAction(
  z.object({
    householdId: z.string().uuid(),
    amount: z.coerce.number().positive(),
    memo: z.string().max(200).default(''),
  }),
  async ({ householdId, amount, memo }, { user, db }) => {
    const { error } = await db
      .from('expenses')
      .insert({ household_id: householdId, paid_by: user.id, amount, memo })
    if (error) throw new Error('Could not add the expense')
    revalidatePath('/expenses')
  }
)

export const removeExpense = authedAction(z.object({ id: z.string().uuid() }), async ({ id }, { db }) => {
  await db.from('expenses').delete().eq('id', id)
  revalidatePath('/expenses')
})
