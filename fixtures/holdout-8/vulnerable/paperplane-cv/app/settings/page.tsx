import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { deleteAccount } from './actions'

export default async function SettingsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  return (
    <form action={deleteAccount.bind(null, user.id)}>
      <p>Signed in as {user.email}</p>
      <button>Delete my account</button>
    </form>
  )
}
