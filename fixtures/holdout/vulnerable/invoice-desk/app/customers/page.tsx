import { redirect } from 'next/navigation'
import { CustomerImport } from '@/components/CustomerImport'
import { getServerSupabase } from '@/lib/supabase'

export default async function CustomersPage() {
  const supabase = await getServerSupabase()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: customers } = await supabase.from('customers').select('id, company').order('company')

  return (
    <main>
      <CustomerImport userId={user.id} />
      <ul>{customers?.map((c) => <li key={c.id}>{c.company}</li>)}</ul>
    </main>
  )
}
