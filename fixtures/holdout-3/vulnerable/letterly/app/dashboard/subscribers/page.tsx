import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { admin } from '@/lib/admin'
import { createClient } from '@/lib/supabase-server'

export default async function SubscribersPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: subscribers } = await supabase
    .from('subscribers')
    .select('id, email, created_at')
    .eq('owner_id', user.id)
    .order('created_at', { ascending: false })

  async function removeSubscriber(formData: FormData) {
    'use server'
    const id = String(formData.get('id'))
    await admin.from('subscribers').delete().eq('id', id)
    revalidatePath('/dashboard/subscribers')
  }

  return (
    <table>
      <tbody>
        {subscribers?.map((s) => (
          <tr key={s.id}>
            <td>{s.email}</td>
            <td>
              <form action={removeSubscriber}>
                <input type="hidden" name="id" value={s.id} />
                <button>Remove</button>
              </form>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
