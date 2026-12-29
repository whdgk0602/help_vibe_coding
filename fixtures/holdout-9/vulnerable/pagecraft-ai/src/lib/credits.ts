import { supabase } from './supabase'

export const COST_PER_PAGE = 5

export async function getBalance(userId: string) {
  const { data, error } = await supabase
    .from('credit_ledger')
    .select('delta')
    .eq('user_id', userId)
  if (error) throw error
  return data.reduce((sum, row) => sum + row.delta, 0)
}
